export type InstagramMediaType = "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
export type FeedAssetType = "IMAGE" | "VIDEO";

export type FeedMediaItem = {
  /** ID del media o del hijo del carrusel en Instagram. */
  id: string;
  type: FeedAssetType;
  /** Copia WebP propia (en VIDEO es el póster). Nunca un CDN de Instagram. */
  src: string;
  width: number;
  height: number;
  alt: string;
  /** false si Instagram no expone media_url (audio licenciado, copyright, etc.). */
  replicable: boolean;
};

export type FeedPost = {
  id: string;
  slug: string;
  permalink: string;
  caption: string;
  title: string;
  excerpt: string;
  /** ISO 8601 UTC. Vacío si Instagram no devolvió timestamp válido. */
  publishedAt: string;
  mediaType: InstagramMediaType;
  /** Ítems del carrusel original; puede ser mayor que items.length si algún ítem no se pudo copiar. */
  totalItems: number;
  cover: { src: string; width: number; height: number; alt: string };
  items: FeedMediaItem[];
};

export type InstagramFeed = {
  updatedAt: string | null;
  posts: FeedPost[];
};

export type InstagramState = {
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
export function deriveTitle(caption: string, fallback = "Publicación de Instagram"): string {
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

export function formatPostDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Argentina/Salta" })
    .format(date)
    .replace(".", "");
}
