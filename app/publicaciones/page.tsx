import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/Footer";
import PostCard from "@/components/PostCard";
import SiteHeader from "@/components/SiteHeader";
import { getAllPosts } from "@/lib/social-feed";
import { FEED_MAX_POSTS } from "@/lib/social";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Publicaciones · ${site.name}`,
  description: `Últimas publicaciones de Instagram de ${site.name}: trabajos de taller, mantenimiento y armado de PC en Salta.`,
  alternates: { canonical: "/publicaciones" },
};

export default function PublicacionesPage() {
  const posts = getAllPosts().slice(0, FEED_MAX_POSTS);

  return (
    <>
      <a href="#publicaciones" className="skip-link">
        Saltar al contenido
      </a>
      <SiteHeader />
      <main id="publicaciones" className="mx-auto w-full max-w-6xl flex-1 scroll-mt-20 px-6 py-16 sm:py-24">
        <div className="max-w-3xl">
          <p className="eyebrow">Instagram</p>
          <h1 className="display mt-4 text-3xl sm:text-5xl">Publicaciones de {site.name}</h1>
          <p className="mt-4 max-w-[60ch] text-mist/70">
            Copia de lo que publicamos en Instagram para consultar sin cuenta desde el sitio: trabajos reales, procesos
            de mantenimiento, armados y novedades de nuestras sucursales en Salta. Cada publicación enlaza a su original.
          </p>
          <div className="mt-6 flex flex-wrap gap-4">
            <a href={site.social.instagram} target="_blank" rel="noopener noreferrer" className="btn-lime">
              Seguinos en Instagram
            </a>
            <Link href="/#servicios" className="btn-ghost">
              Ver servicios y precios
            </Link>
          </div>
        </div>

        {posts.length === 0 ? (
          <div className="post-empty mt-12">
            <p className="font-semibold text-mist">Todavía no hay publicaciones sincronizadas en el sitio.</p>
            <p className="mt-2 text-sm text-mist/70">
              Podés ver las últimas en{" "}
              <a
                href={site.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-lime"
              >
                nuestro Instagram
              </a>
              .
            </p>
          </div>
        ) : (
          <div className="post-grid mt-12">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
