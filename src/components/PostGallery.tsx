"use client";

import Image from "next/image";
import { useState } from "react";
import { SOCIAL_LABELS, type FeedPost } from "@/lib/social";

/**
 * Galería de una publicación (imagen, video-póster o carrusel de hasta 20 ítems).
 * Las copias son propias (WebP en R2); los videos enlazan al original de la red social
 * porque en el sitio se guarda solo el póster.
 */
export default function PostGallery({ post }: { post: FeedPost }) {
  const { items, permalink } = post;
  const sourceLabel = SOCIAL_LABELS[post.source];
  const [index, setIndex] = useState(0);
  const current = items[Math.min(index, items.length - 1)];
  if (!current) return null;

  const multiple = items.length > 1;
  const go = (next: number) => setIndex((next + items.length) % items.length);

  return (
    <div
      className="post-gallery"
      role="group"
      aria-roledescription={multiple ? "carrusel" : "galería"}
      aria-label={`Imágenes de la publicación ${post.title}`}
      tabIndex={multiple ? 0 : undefined}
      onKeyDown={(event) => {
        if (!multiple) return;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          go(index - 1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          go(index + 1);
        }
      }}
    >
      <figure className="post-slide">
        <Image
          key={current.id}
          src={current.src}
          alt={current.alt}
          width={current.width}
          height={current.height}
          sizes="(max-width: 900px) 100vw, 680px"
          className="post-slide-img"
          priority={index === 0}
        />
        {current.type === "VIDEO" && (
          <figcaption className="post-slide-caption">
            Video
            {permalink && (
              <>
                {" · "}
                <a href={permalink} target="_blank" rel="noopener noreferrer">
                  Ver en {sourceLabel}
                </a>
              </>
            )}
          </figcaption>
        )}
      </figure>

      {multiple && (
        <>
          <div className="post-gallery-bar">
            <button type="button" className="post-gallery-btn" aria-label="Imagen anterior" onClick={() => go(index - 1)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <span className="post-gallery-count" aria-live="polite">
              {index + 1} / {items.length}
            </span>
            <button type="button" className="post-gallery-btn" aria-label="Imagen siguiente" onClick={() => go(index + 1)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
          <ul className="post-thumbs" aria-label="Miniaturas del carrusel">
            {items.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="post-thumb"
                  aria-label={`Ver imagen ${i + 1} de ${items.length}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => setIndex(i)}
                >
                  <Image src={item.src} alt="" width={item.width} height={item.height} sizes="64px" className="post-thumb-img" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
