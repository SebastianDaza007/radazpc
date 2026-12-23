// Run with: node scripts/verify-instagram.mts
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  deriveExcerpt,
  deriveTitle,
  formatPostDate,
  normalizeCaption,
  stripHashtags,
  type FeedPost,
  type SocialFeed,
} from "../src/lib/social.ts";
import {
  draftFromIgMedia,
  finalizePost,
  sortPosts,
  uniquePostSlug,
  type IgMedia,
  type StoredAsset,
} from "../src/lib/social.build.ts";
import { pickInstagramAccount } from "./lib/instagram-graph.mts";

// --- Caption helpers -------------------------------------------------------
assert.equal(normalizeCaption("  Hola  \r\n\r\n\r\nmundo  \r\n"), "Hola\n\nmundo");
assert.equal(normalizeCaption("Sin cambios\r\nlínea 2"), "Sin cambios\nlínea 2");
assert.equal(stripHashtags("Mantenimiento #PC #armado_gamer listo"), "Mantenimiento listo");
assert.equal(deriveTitle("Limpieza completa de PC\n\nDetalles del trabajo"), "Limpieza completa de PC");
assert.equal(deriveTitle("#mantenimiento #gamer", "Publicación de Instagram"), "Publicación de Instagram");
assert.equal(deriveTitle("   "), "Publicación");
const longTitle = deriveTitle("Armado de PC gamer con RTX y monitor 144Hz para juegos competitivos en Salta");
assert.ok(longTitle.endsWith("…") && longTitle.length <= 70, `título recortado: ${longTitle}`);
assert.equal(deriveExcerpt("Título\n\nTexto con #hashtag y más detalles"), "Texto con y más detalles");
assert.equal(deriveExcerpt("Solo una línea larga"), "Solo una línea larga");
assert.equal(deriveExcerpt(""), "");
const longExcerpt = deriveExcerpt(`Título\n${"palabra ".repeat(40)}`, 60);
assert.ok(longExcerpt.endsWith("…") && longExcerpt.length <= 60, `resumen recortado: ${longExcerpt}`);
assert.equal(formatPostDate(""), "");
assert.equal(formatPostDate("no-es-fecha"), "");
assert.match(formatPostDate("2026-12-20T12:00:00.000Z"), /2026/);

// --- Drafts from Instagram media ------------------------------------------
const image: IgMedia = {
  id: "1",
  caption: "Armado gamer\nPC Ryzen lista para jugar",
  media_type: "IMAGE",
  permalink: "https://www.instagram.com/p/abc/",
  timestamp: "2026-12-20T12:00:00+0000",
  media_url: "https://cdn.example/img.jpg",
  alt_text: "PC armada con luces",
};
const dImg = draftFromIgMedia(image);
assert.equal(dImg.source, "instagram");
assert.equal(dImg.mediaType, "IMAGE");
assert.equal(dImg.assets.length, 1);
assert.equal(dImg.assets[0].downloadUrl, image.media_url);
assert.equal(dImg.assets[0].replicable, true);
assert.equal(dImg.assets[0].alt, "PC armada con luces");
assert.equal(dImg.publishedAt, "2026-12-20T12:00:00.000Z");
assert.equal(dImg.totalItems, 1);

const video: IgMedia = {
  id: "2",
  caption: "Reel del taller",
  media_type: "VIDEO",
  thumbnail_url: "https://cdn.example/thumb.jpg",
};
const dVideo = draftFromIgMedia(video);
assert.equal(dVideo.assets[0].type, "VIDEO");
assert.equal(dVideo.assets[0].downloadUrl, "https://cdn.example/thumb.jpg");
assert.equal(dVideo.assets[0].replicable, false, "video sin media_url (audio licenciado) no es replicable");
assert.equal(dVideo.publishedAt, "");

const videoWithUrl: IgMedia = { ...video, media_url: "https://cdn.example/reel.mp4" };
assert.equal(draftFromIgMedia(videoWithUrl).assets[0].replicable, true);

const album: IgMedia = {
  id: "3",
  caption: "Carrusel de trabajos #salta\nTexto del carrusel",
  media_type: "CAROUSEL_ALBUM",
  permalink: "https://www.instagram.com/p/album/",
  timestamp: "2026-12-19T10:00:00+0000",
  children: {
    data: [
      { id: "a1", media_type: "IMAGE", media_url: "https://cdn.example/1.jpg", alt_text: "Foto 1" },
      { id: "a2", media_type: "VIDEO", media_url: "https://cdn.example/v.mp4", thumbnail_url: "https://cdn.example/v.jpg" },
      { id: "a3", media_type: "VIDEO", thumbnail_url: "https://cdn.example/v2.jpg" },
      { id: "a4", media_type: "CAROUSEL_ALBUM" },
    ],
  },
};
const dAlbum = draftFromIgMedia(album);
assert.equal(dAlbum.mediaType, "CAROUSEL_ALBUM");
assert.equal(dAlbum.assets.length, 3);
assert.equal(dAlbum.totalItems, 3);
assert.deepEqual(
  dAlbum.assets.map((a) => [a.itemId, a.type, a.downloadUrl, a.replicable]),
  [
    ["a1", "IMAGE", "https://cdn.example/1.jpg", true],
    ["a2", "VIDEO", "https://cdn.example/v.jpg", true],
    ["a3", "VIDEO", "https://cdn.example/v2.jpg", false],
  ],
  "carrusel: imágenes usan media_url y videos usan el póster thumbnail_url",
);

// --- Finalize + slugs -----------------------------------------------------
const stored = new Map<string, StoredAsset>([
  ["a1", { src: "https://media.radazpc.com/instagram/3/01.webp", width: 1080, height: 1350 }],
  ["a2", { src: "https://media.radazpc.com/instagram/3/02.webp", width: 1280, height: 720 }],
]);
const taken = new Set<string>();
const post = finalizePost(dAlbum, stored, { takenSlugs: taken, brandName: "Radaz PC" });
assert.ok(post, "se arma la publicación con al menos la portada");
assert.equal(post.source, "instagram");
assert.equal(post.title, "Carrusel de trabajos");
assert.equal(post.excerpt, "Texto del carrusel");
assert.equal(post.slug, "carrusel-de-trabajos");
assert.ok(taken.has("carrusel-de-trabajos"));
assert.equal(post.totalItems, 3, "conserva el total original aunque falte un ítem");
assert.equal(post.items.length, 2);
assert.equal(post.cover.src, stored.get("a1")!.src);
assert.equal(post.cover.alt, "Foto 1");
assert.equal(post.items[0].alt, "Foto 1");
assert.equal(post.items[1].alt, "Carrusel de trabajos — Radaz PC");
assert.equal(post.items[1].type, "VIDEO");

const again = finalizePost(dAlbum, stored, { takenSlugs: taken, brandName: "Radaz PC" });
assert.equal(again?.slug, "carrusel-de-trabajos-2", "slugs repetidos reciben sufijo numérico");

assert.equal(
  finalizePost(dAlbum, new Map([["a2", stored.get("a2")!]]), { takenSlugs: new Set(), brandName: "Radaz PC" }),
  null,
  "sin portada no se publica una tarjeta vacía",
);
assert.equal(
  finalizePost(dAlbum, new Map(), { takenSlugs: new Set(), brandName: "Radaz PC" }),
  null,
);
assert.equal(uniquePostSlug("¡¡¡!", "999", new Set()), "publicacion-999");

// --- Ordering -------------------------------------------------------------
const make = (id: string, publishedAt: string) => ({ id, publishedAt }) as FeedPost;
const sorted = sortPosts([
  make("old", "2026-01-01T00:00:00.000Z"),
  make("none", ""),
  make("new", "2026-12-01T00:00:00.000Z"),
]);
assert.deepEqual(sorted.map((p) => p.id), ["new", "old", "none"]);

// --- Versioned feed -------------------------------------------------------
const raw = await readFile(new URL("../data/instagram/posts.json", import.meta.url), "utf8");
const feed = JSON.parse(raw) as SocialFeed;
assert.ok(Array.isArray(feed.posts), "data/instagram/posts.json debe tener posts[]");
assert.ok(feed.updatedAt === null || typeof feed.updatedAt === "string");
assert.equal(new Set(feed.posts.map((p) => p.slug)).size, feed.posts.length, "slugs únicos en instagram");
for (const item of feed.posts) {
  assert.equal(item.source, "instagram", "source correcto en instagram");
  assert.ok(item.cover && typeof item.cover.src === "string", "cada publicación tiene portada");
}

// --- Instagram account picker ---------------------------------------------
assert.deepEqual(
  pickInstagramAccount([
    { id: "1", username: "otra" },
    { id: "2", username: "radazpc" },
  ]),
  { id: "2", username: "radazpc" },
);
assert.deepEqual(pickInstagramAccount([{ id: "3", username: "otra" }]), { id: "3", username: "otra" });
assert.equal(pickInstagramAccount([]), undefined);

console.log("verify-instagram: ok");
