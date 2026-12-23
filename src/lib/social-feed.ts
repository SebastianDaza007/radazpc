import instagramRaw from "../../data/instagram/posts.json";
import { sortPosts, type FeedPost } from "./social";

/**
 * Feed generado por `scripts/sync-instagram.mts`.
 * El JSON se versiona y se importa en build: nunca se consulta el CDN de
 * Instagram desde el navegador ni se exponen tokens. Para actualizar, correr el
 * sync y volver a compilar/desplegar el sitio.
 */
type RawFeed = { updatedAt?: string | null; posts?: Partial<FeedPost>[] };

const RAW_FEED = instagramRaw as RawFeed;

function safeHttpsUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function normalizePost(post: Partial<FeedPost>): FeedPost | null {
  if (!post || typeof post.id !== "string" || typeof post.slug !== "string" || !post.cover) return null;
  const items = Array.isArray(post.items) ? post.items : [];
  return {
    id: post.id,
    slug: post.slug,
    source: "instagram",
    permalink: safeHttpsUrl(post.permalink),
    caption: post.caption ?? "",
    title: post.title ?? "",
    excerpt: post.excerpt ?? "",
    publishedAt: post.publishedAt ?? "",
    mediaType: post.mediaType ?? "IMAGE",
    totalItems: post.totalItems ?? items.length,
    cover: post.cover,
    items,
  };
}

let cachedPosts: FeedPost[] | null = null;

export function getAllPosts(): FeedPost[] {
  if (!cachedPosts) {
    const collected: FeedPost[] = [];
    for (const raw of RAW_FEED.posts ?? []) {
      const post = normalizePost(raw);
      if (post) collected.push(post);
    }
    cachedPosts = sortPosts(collected);
  }
  return cachedPosts;
}

export function getPostBySlug(slug: string): FeedPost | undefined {
  return getAllPosts().find((post) => post.slug === slug);
}

export function getFeedUpdatedAt(): string | null {
  return RAW_FEED.updatedAt ?? null;
}
