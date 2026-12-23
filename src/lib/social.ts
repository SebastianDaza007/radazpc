export type SocialSource = "instagram";
export const SOCIAL_SOURCES: readonly SocialSource[] = ["instagram"];

/** Máximo de publicaciones que se conservan y muestran para no densificar el sitio. */
export const FEED_MAX_POSTS = 3;

export const SOCIAL_LABELS: Record<SocialSource, string> = {
  instagram: "Instagram",
};

export type FeedMediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
export type FeedAssetType = "IMAGE" | "VIDEO";

export type FeedMediaItem = {
  /** ID del media o del hijo del carrusel en la red original. */
  id: string;
  type: FeedAssetType;
  /** Copia WebP propia (en VIDEO es el póster). Nunca un CDN de la red social. */
  src: string;
  width: number;
  height: number;
  alt: string;
  /** false si la API no expone el archivo original (videos en general o audio licenciado). */
  replicable: boolean;
};

export type FeedCover = {
  src: string;
  width: number;
  height: number;
  alt: string;
};

export type FeedPost = {
  id: string;
  slug: string;
  source: SocialSource;
  permalink: string;
  caption: string;
  title: string;
  excerpt: string;
  /** ISO 8601 UTC. Vacío si la red no devolvió fecha válida. */
  publishedAt: string;
  mediaType: FeedMediaType;
  /** Ítems del carrusel original; puede ser mayor que items.length si algún ítem no se pudo copiar. */
  totalItems: number;
  cover: FeedCover;
  items: FeedMediaItem[];
};

export type SocialFeed = {
  updatedAt: string | null;
  posts: FeedPost[];
};

export type SocialState = {
  lastSyncAt: string | null;
  lastMediaId: string | null;
  knownIds: string[];
};

const HASHTAGS = /#[\p{L}\p{N}_]+/gu;

/** Normaliza saltos de línea y espacios del caption sin alterar su contenido visible. */
export function normalizeCaption(caption: string): string {
  return caption.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function stripHashtags(text: string): string {
  return text
    .replace(HASHTAGS, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

function captionLines(caption: string): string[] {
  return stripHashtags(normalizeCaption(caption))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Título para la web: primera línea del caption, sin hashtags, recortada a ~70 caracteres. */
export function deriveTitle(caption: string, fallback = "Publicación"): string {
  const first = captionLines(caption)[0]?.replace(/^[-–•·\s]+/, "") ?? "";
  if (!first) return fallback;
  if (first.length <= 70) return first;
  return `${first.slice(0, 69).replace(/\s+\S*$/, "")}…`;
}

/** Resumen para tarjetas: el resto del caption, sin hashtags, recortado a `max` caracteres. */
export function deriveExcerpt(caption: string, max = 160): string {
  const lines = captionLines(caption);
  const body = (lines.slice(1).join(" ") || lines[0] || "").trim();
  if (!body) return "";
  if (body.length <= max) return body;
  return `${body.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

export const DEFAULT_TITLE_BY_SOURCE: Record<SocialSource, string> = {
  instagram: "Publicación de Instagram",
};

export function formatPostDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Argentina/Salta" })
    .format(date)
    .replace(".", "");
}

/** Más recientes primero; los que no tienen fecha válida van al final. */
export function sortPosts(posts: FeedPost[]): FeedPost[] {
  return [...posts].sort((a, b) => {
    if (!a.publishedAt && !b.publishedAt) return 0;
    if (!a.publishedAt) return 1;
    if (!b.publishedAt) return -1;
    return a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0;
  });
}
