import Link from "next/link";
import { getAllPosts } from "@/lib/social-feed";
import { FEED_MAX_POSTS } from "@/lib/social";
import { site } from "@/lib/site";
import PostCard from "./PostCard";

const HOME_LIMIT = FEED_MAX_POSTS;

/** Sección de inicio con lo último de Instagram (la red principal de Radaz PC). */
export default function LatestPosts() {
  const posts = getAllPosts();
  const latest = posts.slice(0, HOME_LIMIT);
  const gridClass = latest.length === 2 ? "post-grid post-grid-2" : latest.length === 1 ? "post-grid post-grid-1" : "post-grid";

  return (
    <section id="publicaciones" className="mx-auto w-full max-w-6xl scroll-mt-20 px-6 py-24">
      <div className="mb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <p className="eyebrow">Instagram</p>
          <h2 className="display mt-4 text-3xl sm:text-5xl">Últimas publicaciones</h2>
          <p className="mt-4 max-w-[60ch] text-mist/70">
            Trabajos reales del taller, consejos y novedades de {site.name}. Lo que publicamos en Instagram queda acá
            para verlo sin cuenta y desde el sitio.
          </p>
        </div>
        <a href={site.social.instagram} target="_blank" rel="noopener noreferrer" className="btn-ghost shrink-0">
          Seguinos en Instagram
        </a>
      </div>

      {latest.length === 0 ? (
        <div className="post-empty">
          <p className="font-semibold text-mist">Todavía no hay publicaciones de Instagram sincronizadas en el sitio.</p>
          <p className="mt-2 text-sm text-mist/70">
            Mientras tanto, podés ver las últimas en{" "}
            <a
              href={site.social.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 hover:text-lime"
            >
              Instagram
            </a>
            .
          </p>
        </div>
      ) : (
        <>
          <div className={gridClass}>
            {latest.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link href="/publicaciones" className="btn-ghost">
              Ver todas las publicaciones
            </Link>
            {posts.length > HOME_LIMIT && (
              <span className="text-sm text-mist/60">{posts.length} publicaciones de Instagram en el sitio</span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
