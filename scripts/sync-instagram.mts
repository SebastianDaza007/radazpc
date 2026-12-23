// Run with: npm run sync:instagram
import { draftFromIgMedia, type IgMedia } from "../src/lib/social.build.ts";
import { getInstagramGraphBase, resolveInstagramAccount } from "./lib/instagram-graph.mts";
import { isMain, logRunError, runSync } from "./lib/sync-common.mts";

const GRAPH_BASE = getInstagramGraphBase();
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

function getInstagramAccessToken(): string {
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) {
    throw new Error(
      "Falta IG_ACCESS_TOKEN. En el panel de Meta: Instagram > API setup with Unified login > Generar tokens de acceso; pegalo en .env.local.",
    );
  }
  return token;
}

async function fetchAllMedia(
  accountId: string,
  token: string,
  maxPosts: number,
  pageLimit: number,
): Promise<IgMedia[]> {
  const all: IgMedia[] = [];
  let url: string | undefined =
    `${GRAPH_BASE}/${encodeURIComponent(accountId)}/media?fields=${encodeURIComponent(FIELDS)}&limit=${pageLimit}&access_token=${encodeURIComponent(token)}`;
  while (url && all.length < maxPosts) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const data = (await res.json()) as { data?: IgMedia[]; paging?: { next?: string }; error?: { message?: string; code?: number } };
    if (!res.ok || data.error) {
      throw new Error(`Instagram Graph HTTP ${res.status}: ${data.error?.message ?? "error desconocido"}`);
    }
    all.push(...(data.data ?? []));
    url = data.paging?.next;
  }
  return all.slice(0, maxPosts);
}

export async function runInstagramSync(): Promise<void> {
  const token = getInstagramAccessToken();
  const accountId = process.env.IG_USER_ID || (await resolveInstagramAccount(token, GRAPH_BASE)).id;
  await runSync<IgMedia>({
    source: "instagram",
    fetchItems: ({ maxPosts, pageLimit }) => fetchAllMedia(accountId, token, maxPosts, pageLimit),
    getId: (item) => item.id,
    describe: (item) => `${item.id} (${item.media_type ?? "?"}) ${item.permalink ?? ""}`,
    buildDraft: draftFromIgMedia,
  });
}

if (isMain(import.meta.url)) {
  runInstagramSync().catch((error) => {
    logRunError("instagram", error);
    process.exitCode = 1;
  });
}
