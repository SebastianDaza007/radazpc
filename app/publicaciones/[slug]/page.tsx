import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Footer from "@/components/Footer";
import PostGallery from "@/components/PostGallery";
import SiteHeader from "@/components/SiteHeader";
import { formatPostDate, SOCIAL_LABELS, type FeedMediaType } from "@/lib/social";
import { getAllPosts, getPostBySlug } from "@/lib/social-feed";
import { site } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

function mediaLabel(mediaType: FeedMediaType, totalItems: number): string {
  if (mediaType === "CAROUSEL_ALBUM") return `Carrusel · ${totalItems} ${totalItems === 1 ? "imagen" : "imágenes"}`;
  if (mediaType === "VIDEO") return "Video";
  return "Fotografía";
}

export function generateStaticParams() {
  const slugs = getAllPosts().map((post) => post.slug);
  // Con Cache Components no se permite un array vacío; el placeholder solo
  // valida el build y siempre termina en notFound() hasta el primer sync.
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: "__placeholder__" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) return { title: `Publicación no encontrada · ${site.name}` };

  const description = post.excerpt || post.title;
  const coverSrc = post.cover.src;
  const absoluteCover = /^https?:\/\//.test(coverSrc) ? coverSrc : undefined;
  const coverAlt = post.cover.alt || post.title;
  return {
    title: `${post.title} · ${site.name}`,
    description,
    alternates: { canonical: `/publicaciones/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.publishedAt || undefined,
      images: absoluteCover ? [{ url: absoluteCover, alt: coverAlt }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description,
      images: absoluteCover ? [absoluteCover] : undefined,
    },
  };
}

async function PublicacionContent({ params }: Props) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();

  const date = formatPostDate(post.publishedAt);
  const sourceLabel = SOCIAL_LABELS[post.source];

  return (
    <main id="publicacion" className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 sm:py-16">
      <Link
        href="/publicaciones"
        className="inline-flex items-center gap-2 text-sm text-mist/70 underline-offset-4 transition-colors hover:text-lime hover:underline"
      >
        <span aria-hidden="true">←</span> Volver a publicaciones
      </Link>

      <article className="mt-6">
        <header className="post-detail-head">
          <div className="post-detail-meta">
            {date && <time dateTime={post.publishedAt}>{date}</time>}
            <span className="post-detail-chip">{mediaLabel(post.mediaType, post.totalItems)}</span>
          </div>
          <h1 className="display mt-3 text-3xl sm:text-5xl">{post.title}</h1>
        </header>

        <div className="post-detail-grid">
          <PostGallery post={post} />

          <aside className="post-detail-side">
            {post.caption && <p className="post-caption">{post.caption}</p>}
            {post.permalink && (
              <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="btn-lime">
                Ver publicación original en {sourceLabel}
              </a>
            )}
            <div className="post-detail-cta">
              <p className="font-semibold text-mist">¿Tenés una consulta por tu PC?</p>
              <p className="mt-1 text-sm text-mist/70">
                Escribinos por WhatsApp o armá tu presupuesto con precios a la vista.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={site.whatsapp} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                  Escribinos por WhatsApp
                </a>
                <Link href="/#presupuesto" className="btn-ghost">
                  Armar presupuesto
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </article>
    </main>
  );
}

export default function PublicacionPage({ params }: Props) {
  return (
    <>
      <a href="#publicacion" className="skip-link">
        Saltar al contenido
      </a>
      <SiteHeader />
      <Suspense
        fallback={
          <main id="publicacion" className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 sm:py-16">
            <div className="post-empty">
              <p className="font-semibold text-mist">Cargando publicación…</p>
            </div>
          </main>
        }
      >
        <PublicacionContent params={params} />
      </Suspense>
      <Footer />
    </>
  );
}
