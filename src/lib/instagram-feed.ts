import raw from "../../data/instagram/posts.json";
import type { FeedPost, InstagramFeed } from "./instagram";

/**
 * Feed de Instagram generado por `scripts/sync-instagram.mts` en GitHub Actions.
 * El JSON se versiona y se importa en build: nunca se consulta el CDN de Instagram
 * desde el navegador ni se exponen tokens. Para actualizar, el workflow hace commit
 * y el deploy de Cloudflare reconstruye el sitio.
 */
const feed = raw as unknown as InstagramFeed;

export function getInstagramFeed(): InstagramFeed {
  return {
    updatedAt: feed.updatedAt ?? null,
    posts: Array.isArray(feed.posts) ? feed.posts : [],
  };
}

export function getAllPosts(): FeedPost[] {
  return [...getInstagramFeed().posts].sort((a, b) => {
    if (!a.publishedAt && !b.publishedAt) return 0;
    if (!a.publishedAt) return 1;
    if (!b.publishedAt) return -1;
    return a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0;
  });
}

export function getPostBySlug(slug: string): FeedPost | undefined {
  return getInstagramFeed().posts.find((post) => post.slug === slug);
}
