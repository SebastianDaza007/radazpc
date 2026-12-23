import {
  DEFAULT_TITLE_BY_SOURCE,
  deriveExcerpt,
  deriveTitle,
  normalizeCaption,
  type FeedMediaItem,
  type FeedMediaType,
  type FeedPost,
  type SocialSource,
} from "./social.ts";
import { slugify } from "./prices.parse.ts";

export { sortPosts } from "./social.ts";

/** Respuesta cruda de `GET /<IG_ID>/media` y de `children` (Instagram API with Unified Login). */
export type IgMedia = {
  id: string;
  caption?: string;
  media_type?: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: string;
  permalink?: string;
  timestamp?: string;
  media_url?: string;
  thumbnail_url?: string;
  alt_text?: string;
  children?: { data?: IgMedia[] };
};

export type DraftAsset = {
  itemId: string;
  /** Posición original en el carrusel (0-based). */
  index: number;
  type: "IMAGE" | "VIDEO";
  /** URL a descargar para guardar copia propia (en VIDEO es el póster). null si no hay. */
  downloadUrl: string | null;
  /** Si la API expone el archivo de video original (en el sitio se guarda solo el póster). */
  replicable: boolean;
  alt: string;
};

export type PostDraft = {
  source: SocialSource;
  id: string;
  permalink: string;
  caption: string;
  mediaType: FeedMediaType;
  publishedAt: string;
  totalItems: number;
  assets: DraftAsset[];
};

export type StoredAsset = { src: string; width: number; height: number };

export function toIso(timestamp: string | undefined): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function assetFromMediaItem(media: IgMedia, index: number): DraftAsset {
  const video = media.media_type === "VIDEO";
  return {
    itemId: media.id,
    index,
    type: video ? "VIDEO" : "IMAGE",
    downloadUrl: (video ? media.thumbnail_url : media.media_url) ?? null,
    replicable: Boolean(media.media_url),
    alt: media.alt_text ?? "",
  };
}

/**
 * Convierte un media de Instagram en un borrador con los ítems descargables.
 * En videos la copia web es el póster (`thumbnail_url`); el archivo de video no se
 * guarda y `replicable` indica si tenía `media_url` disponible.
 */
export function draftFromIgMedia(media: IgMedia): PostDraft {
  const caption = normalizeCaption(media.caption ?? "");
  const mediaType: FeedMediaType = media.media_type === "VIDEO" || media.media_type === "CAROUSEL_ALBUM" ? media.media_type : "IMAGE";
  const children = (media.children?.data ?? []).filter((child) => child.media_type === "IMAGE" || child.media_type === "VIDEO");

  let assets: DraftAsset[];
  if (mediaType === "CAROUSEL_ALBUM" && children.length > 0) {
    assets = children.map((child, index) => assetFromMediaItem(child, index));
  } else {
    assets = [assetFromMediaItem(media, 0)];
  }

  return {
    source: "instagram",
    id: media.id,
    permalink: media.permalink ?? "",
    caption,
    mediaType,
    publishedAt: toIso(media.timestamp),
    totalItems: mediaType === "CAROUSEL_ALBUM" ? Math.max(children.length, 1) : 1,
    assets,
  };
}

/** Slug estable a partir del título; agrega sufijo numérico si ya está tomado. */
export function uniquePostSlug(title: string, id: string, taken: Set<string>, prefix?: string): string {
  const baseTitle = slugify(title).slice(0, 60).replace(/-+$/g, "") || `publicacion-${slugify(id)}`;
  const base = prefix ? `${slugify(prefix)}-${baseTitle}`.slice(0, 72).replace(/-+$/g, "") : baseTitle;
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
  taken.add(candidate);
  return candidate;
}

/**
 * Arma la entrada pública del feed con las copias ya almacenadas.
 * Devuelve null si no se pudo guardar la portada (no se publica una tarjeta vacía).
 */
export function finalizePost(
  draft: PostDraft,
  stored: Map<string, StoredAsset>,
  options: { takenSlugs: Set<string>; brandName: string; slugPrefix?: string },
): FeedPost | null {
  const title = deriveTitle(draft.caption, DEFAULT_TITLE_BY_SOURCE[draft.source]);
  const fallbackAlt = `${title} — ${options.brandName}`;
  const items: FeedMediaItem[] = [];
  for (const asset of draft.assets) {
    const copy = stored.get(asset.itemId);
    if (!copy) continue;
    items.push({
      id: asset.itemId,
      type: asset.type,
      src: copy.src,
      width: copy.width,
      height: copy.height,
      alt: asset.alt || fallbackAlt,
      replicable: asset.replicable,
    });
  }

  const first = draft.assets[0];
  const coverCopy = first ? stored.get(first.itemId) : undefined;
  if (items.length === 0 || !first || !coverCopy) return null;

  const slug = uniquePostSlug(title, draft.id, options.takenSlugs, options.slugPrefix);
  const excerpt = deriveExcerpt(draft.caption);

  return {
    id: draft.id,
    slug,
    source: draft.source,
    permalink: draft.permalink,
    caption: draft.caption,
    title,
    excerpt,
    publishedAt: draft.publishedAt,
    mediaType: draft.mediaType,
    totalItems: draft.totalItems,
    cover: { src: coverCopy.src, width: coverCopy.width, height: coverCopy.height, alt: items[0].alt },
    items,
  };
}
