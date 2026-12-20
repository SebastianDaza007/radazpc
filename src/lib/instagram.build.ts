import { deriveExcerpt, deriveTitle, normalizeCaption, type FeedMediaItem, type FeedPost, type InstagramMediaType } from "./instagram.ts";
import { slugify } from "./prices.parse.ts";

/** Respuesta cruda de `GET /me/media` y de `children` (Instagram API with Instagram Login). */
export type IgMedia = {
  id: string;
  caption?: string;
  media_type?: InstagramMediaType;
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
  /** Si el video expone media_url (si no: audio licenciado/copyright, no se puede replicar como video). */
  replicable: boolean;
  alt: string;
};

export type PostDraft = {
  id: string;
  permalink: string;
  caption: string;
  mediaType: InstagramMediaType;
  publishedAt: string;
  totalItems: number;
  assets: DraftAsset[];
};

function toIso(timestamp: string | undefined): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function isVideo(media: IgMedia): boolean {
  return media.media_type === "VIDEO";
}

/**
 * Convierte un media de Instagram en un borrador con los ítems descargables.
 * En videos la copia web es el póster (`thumbnail_url`); el archivo de video no se
 * guarda en la Fase 1 y `replicable` indica si tenía `media_url` disponible.
 */
export function draftFromIgMedia(media: IgMedia): PostDraft {
  const caption = normalizeCaption(media.caption ?? "");
  const mediaType: InstagramMediaType = media.media_type === "VIDEO" || media.media_type === "CAROUSEL_ALBUM" ? media.media_type : "IMAGE";
  const children = (media.children?.data ?? []).filter((child) => child.media_type === "IMAGE" || child.media_type === "VIDEO");

  let assets: DraftAsset[];
  if (mediaType === "CAROUSEL_ALBUM" && children.length > 0) {
    assets = children.map((child, index) => {
      const video = isVideo(child);
      return {
        itemId: child.id,
        index,
        type: video ? "VIDEO" : "IMAGE",
        downloadUrl: (video ? child.thumbnail_url : child.media_url) ?? null,
        replicable: Boolean(child.media_url),
        alt: child.alt_text ?? "",
      };
    });
  } else {
    const video = mediaType === "VIDEO";
    assets = [
      {
        itemId: media.id,
        index: 0,
        type: video ? "VIDEO" : "IMAGE",
        downloadUrl: (video ? media.thumbnail_url : media.media_url) ?? null,
        replicable: Boolean(media.media_url),
        alt: media.alt_text ?? "",
      },
    ];
  }

  return {
    id: media.id,
    permalink: media.permalink ?? "",
    caption,
    mediaType,
    publishedAt: toIso(media.timestamp),
    totalItems: mediaType === "CAROUSEL_ALBUM" ? Math.max(children.length, 1) : 1,
    assets,
  };
}

export type StoredAsset = { src: string; width: number; height: number };

/** Slug estable a partir del título; agrega sufijo numérico si ya está tomado. */
export function uniquePostSlug(title: string, id: string, taken: Set<string>): string {
  const base = slugify(title).slice(0, 60).replace(/-+$/g, "") || `publicacion-${slugify(id)}`;
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
  taken.add(candidate);
  return candidate;
}

/**
 * Arma la entrada pública del feed con las copias ya almacenadas.
 * Devuelve null si no se pudo guardar ningún ítem (no se publica una tarjeta vacía).
 */
export function finalizePost(
  draft: PostDraft,
  stored: Map<string, StoredAsset>,
  options: { takenSlugs: Set<string>; brandName: string },
): FeedPost | null {
  const title = deriveTitle(draft.caption);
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

  const slug = uniquePostSlug(title, draft.id, options.takenSlugs);
  const excerpt = deriveExcerpt(draft.caption);

  return {
    id: draft.id,
    slug,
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

/** Más recientes primero; los que no tienen fecha válida van al final. */
export function sortPosts(posts: FeedPost[]): FeedPost[] {
  return [...posts].sort((a, b) => {
    if (!a.publishedAt && !b.publishedAt) return 0;
    if (!a.publishedAt) return 1;
    if (!b.publishedAt) return -1;
    return a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0;
  });
}
