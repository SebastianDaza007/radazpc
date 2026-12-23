import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { AwsClient } from "aws4fetch";
import { finalizePost, sortPosts, type PostDraft, type StoredAsset } from "../../src/lib/social.build.ts";
import { FEED_MAX_POSTS, type FeedPost, type SocialFeed, type SocialSource, type SocialState } from "../../src/lib/social.ts";
import { site } from "../../src/lib/site.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCAL_PUBLIC_DIR = path.join(ROOT, "public");

export type MediaStore = {
  name: string;
  put(key: string, body: Buffer, contentType: string): Promise<string>;
};

export function createStore(source: SocialSource): MediaStore {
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
  console.warn(`[${source}] R2 no configurado: guardando copias en public/${source}/ (solo local).`);
  return {
    name: `public/${source} (local)`,
    async put(key, body) {
      const target = path.join(LOCAL_PUBLIC_DIR, key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
      return `/${key}`;
    },
  };
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export type MediaOptions = {
  maxPosts: number;
  pageLimit: number;
  mediaWidth: number;
  webpQuality: number;
};

export function mediaOptions(source: SocialSource): MediaOptions {
  const readNumber = (name: string, fallback: number, max = Number.POSITIVE_INFINITY) => {
    const value = Math.floor(Number(process.env[name] || fallback));
    if (!Number.isFinite(value) || value <= 0) return fallback;
    return Math.min(Math.floor(max), value);
  };
  const maxPosts = readNumber("IG_MAX_POSTS", readNumber("SOCIAL_MAX_POSTS", FEED_MAX_POSTS));
  const mediaWidth = readNumber("IG_MEDIA_WIDTH", readNumber("SOCIAL_MEDIA_WIDTH", 1280));
  const webpQuality = readNumber("IG_WEBP_QUALITY", readNumber("SOCIAL_WEBP_QUALITY", 80), 100);
  void source;
  return { maxPosts, pageLimit: Math.min(25, maxPosts), mediaWidth, webpQuality };
}

const SOURCE_NAMES: Record<SocialSource, string> = {
  instagram: "Instagram",
};

export async function copyAsset(
  downloadUrl: string,
  key: string,
  store: MediaStore,
  options: { mediaWidth: number; webpQuality: number; source: SocialSource },
): Promise<StoredAsset> {
  const res = await fetch(downloadUrl, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`descarga del CDN de ${SOURCE_NAMES[options.source]} HTTP ${res.status}`);
  const input = Buffer.from(await res.arrayBuffer());
  const { data, info } = await sharp(input, { failOn: "none" })
    .rotate()
    .resize({ width: options.mediaWidth, height: options.mediaWidth, fit: "inside", withoutEnlargement: true })
    .webp({ quality: options.webpQuality })
    .toBuffer({ resolveWithObject: true });
  const src = await store.put(key, data, "image/webp");
  return { src, width: info.width, height: info.height };
}

export type RunSyncOptions<T> = {
  source: SocialSource;
  fetchItems: (options: { maxPosts: number; pageLimit: number }) => Promise<T[]>;
  getId: (item: T) => string;
  describe: (item: T) => string;
  buildDraft: (item: T) => PostDraft;
};

export async function runSync<T>(options: RunSyncOptions<T>): Promise<void> {
  const { source } = options;
  const feedPath = path.join(ROOT, "data", source, "posts.json");
  const statePath = path.join(ROOT, "data", source, "state.json");
  const { maxPosts, pageLimit, mediaWidth, webpQuality } = mediaOptions(source);

  const feed = await readJson<SocialFeed>(feedPath, { updatedAt: null, posts: [] });
  const state = await readJson<SocialState>(statePath, { lastSyncAt: null, lastMediaId: null, knownIds: [] });
  // Las publicaciones de demostración (id "demo-*") se descartan al entrar contenido real.
  const existingPosts = feed.posts.filter((post) => !post.id.startsWith("demo-"));
  // Se recuerdan también los IDs que salieron del tope del feed para no reprocesarlos.
  const known = new Set([...feed.posts.map((post) => post.id), ...(state.knownIds ?? [])]);

  const items = await options.fetchItems({ maxPosts, pageLimit });
  const fresh = items.filter((item) => !known.has(options.getId(item)));
  console.log(`[${source}] ${items.length} publicaciones leídas, ${fresh.length} nuevas.`);

  if (fresh.length === 0) {
    console.log(`[${source}] sin cambios en el feed.`);
    return;
  }

  if (process.env.DRY_RUN === "1") {
    for (const item of fresh) console.log(`[${source}] DRY_RUN: ${options.describe(item)}`);
    console.log(`[${source}] DRY_RUN: ${fresh.length} publicaciones nuevas; no se descarga ni escribe nada.`);
    return;
  }

  const store = createStore(source);
  const takenSlugs = new Set(existingPosts.map((post) => post.slug));
  const created: FeedPost[] = [];

  for (const item of fresh) {
    const id = options.getId(item);
    try {
      const draft = options.buildDraft(item);
      const stored = new Map<string, StoredAsset>();
      for (const asset of draft.assets) {
        if (!asset.downloadUrl) {
          console.warn(`[${source}] ${id}: ítem ${asset.index + 1} (${asset.type}) sin URL copiable; se omite.`);
          continue;
        }
        if (source === "instagram" && asset.type === "VIDEO" && !asset.replicable) {
          console.warn(`[${source}] ${id}: video ${asset.itemId} sin media_url (audio licenciado o copyright); se guarda solo el póster.`);
        }
        const key = `${source}/${id}/${String(asset.index + 1).padStart(2, "0")}.webp`;
        try {
          stored.set(asset.itemId, await copyAsset(asset.downloadUrl, key, store, { mediaWidth, webpQuality, source }));
        } catch (error) {
          console.warn(
            `[${source}] ${id}: no se pudo copiar el ítem ${asset.index + 1} (${error instanceof Error ? error.message : "error desconocido"}); se omite.`,
          );
        }
      }
      const post = finalizePost(draft, stored, {
        takenSlugs,
        brandName: site.name,
      });
      if (!post) {
        console.warn(`[${source}] ${id}: no se pudo armar la publicación (sin portada o sin texto); se omite.`);
        continue;
      }
      created.push(post);
    } catch (error) {
      console.error(`[${source}] ${id}: se omite por error (${error instanceof Error ? error.message : "desconocido"}).`);
    }
  }

  if (created.length === 0) {
    console.log(`[${source}] ninguna publicación nueva se pudo procesar; no se modifican los archivos.`);
    return;
  }

  const now = new Date().toISOString();
  const merged = sortPosts([...created, ...existingPosts]);
  const nextFeed: SocialFeed = { updatedAt: now, posts: merged.slice(0, maxPosts) };
  const nextState: SocialState = {
    lastSyncAt: now,
    lastMediaId: nextFeed.posts[0]?.id ?? null,
    knownIds: [...new Set([...merged.map((post) => post.id), ...(state.knownIds ?? [])])].slice(0, 500),
  };
  await mkdir(path.dirname(feedPath), { recursive: true });
  await writeFile(feedPath, `${JSON.stringify(nextFeed, null, 2)}\n`);
  await writeFile(statePath, `${JSON.stringify(nextState, null, 2)}\n`);
  console.log(`[${source}] feed actualizado vía ${store.name}: ${created.length} nuevas, ${nextFeed.posts.length} en total.`);
}

/** true si el script se ejecutó directamente. */
export function isMain(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return pathToFileURL(path.resolve(entry)).href === metaUrl;
}

export function logRunError(source: SocialSource, error: unknown): void {
  console.error(`[${source}] ${error instanceof Error ? error.message : "error desconocido"}`);
}
