// Run with: node --env-file=.env.local scripts/sync-instagram.mts
// En GitHub Actions las credenciales llegan como variables de entorno (secrets).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { AwsClient } from "aws4fetch";
import { draftFromIgMedia, finalizePost, sortPosts, type IgMedia, type StoredAsset } from "../src/lib/instagram.build.ts";
import type { FeedPost, InstagramFeed, InstagramState } from "../src/lib/instagram.ts";
import { site } from "../src/lib/site.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FEED_PATH = path.join(ROOT, "data", "instagram", "posts.json");
const STATE_PATH = path.join(ROOT, "data", "instagram", "state.json");
const LOCAL_PUBLIC_DIR = path.join(ROOT, "public");

const GRAPH_BASE = (process.env.IG_GRAPH_BASE || "https://graph.instagram.com/v27.0").replace(/\/$/, "");
const MAX_POSTS = Math.max(1, Math.floor(Number(process.env.IG_MAX_POSTS || 24)) || 24);
const PAGE_LIMIT = Math.min(25, MAX_POSTS);
const MEDIA_WIDTH = Number(process.env.IG_MEDIA_WIDTH || 1280) || 1280;
const WEBP_QUALITY = Number(process.env.IG_WEBP_QUALITY || 80) || 80;
const FIELDS = [
  "id",
  "caption",
  "media_type",
  "permalink",
  "timestamp",
  "media_url",
  "thumbnail_url",
  "alt_text",
  "children{id,media_type,media_url,thumbnail_url,alt_text}",
].join(",");

type MediaStore = {
  name: string;
  put(key: string, body: Buffer, contentType: string): Promise<string>;
};

function createStore(): MediaStore {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL } = process.env;
  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET && R2_PUBLIC_BASE_URL) {
    const client = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
    const base = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_BUCKET)}`;
    const publicBase = R2_PUBLIC_BASE_URL.replace(/\/$/, "");
    return {
      name: `R2 (${R2_BUCKET})`,
      async put(key, body, contentType) {
        const res = await client.fetch(`${base}/${key}`, {
          method: "PUT",
          headers: {
            "Content-Type": contentType,
            "Cache-Control": "public, max-age=31536000, immutable",
          },
          body: new Uint8Array(body),
        });
        if (!res.ok) throw new Error(`R2 PUT ${key} → HTTP ${res.status}`);
        return `${publicBase}/${key}`;
      },
    };
  }
  // Sin R2 solo se permite el guardado local (desarrollo). En CI fallar cerrado para
  // no publicar URLs /instagram/... que no existirían en el Worker.
  if (process.env.CI) {
    throw new Error(
      "R2 no está configurado (faltan R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET o R2_PUBLIC_BASE_URL).",
    );
  }
  console.warn("[instagram] R2 no configurado: guardando copias en public/instagram/ (solo local).");
  return {
    name: "public/instagram (local)",
    async put(key, body) {
      const target = path.join(LOCAL_PUBLIC_DIR, key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
      return `/${key}`;
    },
  };
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function fetchAllMedia(token: string): Promise<IgMedia[]> {
  const all: IgMedia[] = [];
  let url: string | undefined =
    `${GRAPH_BASE}/me/media?fields=${encodeURIComponent(FIELDS)}&limit=${PAGE_LIMIT}&access_token=${encodeURIComponent(token)}`;
  while (url && all.length < MAX_POSTS) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const data = (await res.json()) as { data?: IgMedia[]; paging?: { next?: string }; error?: { message?: string; code?: number } };
    if (!res.ok || data.error) {
      throw new Error(`Instagram Graph HTTP ${res.status}: ${data.error?.message ?? "error desconocido"}`);
    }
    all.push(...(data.data ?? []));
    url = data.paging?.next;
  }
  return all.slice(0, MAX_POSTS);
}

async function copyAsset(downloadUrl: string, key: string, store: MediaStore): Promise<StoredAsset> {
  const res = await fetch(downloadUrl, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`descarga del CDN de Instagram HTTP ${res.status}`);
  const input = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(input, { failOn: "none" })
    .rotate()
    .resize({ width: MEDIA_WIDTH, height: MEDIA_WIDTH, fit: "inside", withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true });
  const src = await store.put(key, data, "image/webp");
  return { src, width: info.width, height: info.height };
}

async function main(): Promise<void> {
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) {
    console.error("[instagram] Falta IG_ACCESS_TOKEN. En local va en .env.local; en Actions, en los secrets del repo.");
    process.exitCode = 1;
    return;
  }

  const feed = await readJson<InstagramFeed>(FEED_PATH, { updatedAt: null, posts: [] });
  const state = await readJson<InstagramState>(STATE_PATH, { lastSyncAt: null, lastMediaId: null, knownIds: [] });
  // Se recuerdan también los IDs que salieron del tope del feed para no reprocesarlos.
  const known = new Set([...feed.posts.map((post) => post.id), ...(state.knownIds ?? [])]);
  const media = await fetchAllMedia(token);
  const fresh = media.filter((item) => !known.has(item.id));
  console.log(`[instagram] ${media.length} publicaciones leídas, ${fresh.length} nuevas.`);

  if (fresh.length === 0) {
    console.log("[instagram] sin cambios en el feed.");
    return;
  }

  if (process.env.DRY_RUN === "1") {
    for (const item of fresh) {
      console.log(`[instagram] DRY_RUN: ${item.id} (${item.media_type ?? "?"}) ${item.permalink ?? ""}`);
    }
    console.log(`[instagram] DRY_RUN: ${fresh.length} publicaciones nuevas; no se descarga ni escribe nada.`);
    return;
  }

  const store = createStore();
  const takenSlugs = new Set(feed.posts.map((post) => post.slug));
  const created: FeedPost[] = [];
  for (const item of fresh) {
    try {
      const draft = draftFromIgMedia(item);
      const stored = new Map<string, StoredAsset>();
      for (const asset of draft.assets) {
        if (!asset.downloadUrl) {
          console.warn(`[instagram] ${item.id}: ítem ${asset.index + 1} (${asset.type}) sin URL copiable; se omite del carrusel.`);
          continue;
        }
        if (asset.type === "VIDEO" && !asset.replicable) {
          console.warn(`[instagram] ${item.id}: video ${asset.itemId} sin media_url (audio licenciado o copyright); se guarda solo el póster.`);
        }
        const key = `instagram/${item.id}/${String(asset.index + 1).padStart(2, "0")}.webp`;
        stored.set(asset.itemId, await copyAsset(asset.downloadUrl, key, store));
      }
      const post = finalizePost(draft, stored, { takenSlugs, brandName: site.name });
      if (!post) {
        console.warn(`[instagram] ${item.id}: no se pudo copiar ninguna imagen; se omite.`);
        continue;
      }
      created.push(post);
    } catch (error) {
      console.error(`[instagram] ${item.id}: se omite por error (${error instanceof Error ? error.message : "desconocido"}).`);
    }
  }

  if (created.length === 0) {
    console.log("[instagram] ninguna publicación nueva se pudo procesar; no se modifican los archivos.");
    return;
  }

  const now = new Date().toISOString();
  const merged = sortPosts([...created, ...feed.posts]);
  const nextFeed: InstagramFeed = { updatedAt: now, posts: merged.slice(0, MAX_POSTS) };
  const nextState: InstagramState = {
    lastSyncAt: now,
    lastMediaId: nextFeed.posts[0]?.id ?? null,
    knownIds: [...new Set([...merged.map((post) => post.id), ...(state.knownIds ?? [])])].slice(0, 500),
  };
  await writeFile(FEED_PATH, `${JSON.stringify(nextFeed, null, 2)}\n`);
  await writeFile(STATE_PATH, `${JSON.stringify(nextState, null, 2)}\n`);
  console.log(`[instagram] feed actualizado vía ${store.name}: ${created.length} nuevas, ${nextFeed.posts.length} en total.`);
}

await main();
