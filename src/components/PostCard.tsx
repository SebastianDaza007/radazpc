import Image from "next/image";
import Link from "next/link";
import { formatPostDate, type FeedPost } from "@/lib/instagram";

function MediaBadge({ post }: { post: FeedPost }) {
  if (post.mediaType === "CAROUSEL_ALBUM") {
    return (
      <span className="post-badge">
        {post.totalItems} {post.totalItems === 1 ? "imagen" : "imágenes"}
      </span>
    );
  }
  if (post.mediaType === "VIDEO") return <span className="post-badge">Video</span>;
  return null;
}

/** Tarjeta de una publicación de Instagram; enlaza a su copia propia en el sitio. */
export default function PostCard({ post }: { post: FeedPost }) {
  const date = formatPostDate(post.publishedAt);
  return (
    <article className="post-card">
      <Link href={`/publicaciones/${post.slug}`} className="post-card-link">
        <div className="post-card-media">
          <Image
            src={post.cover.src}
            alt={post.cover.alt}
            width={post.cover.width}
            height={post.cover.height}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
            className="post-card-img"
          />
          <MediaBadge post={post} />
        </div>
        <div className="post-card-body">
          {date && (
            <time className="post-date" dateTime={post.publishedAt}>
              {date}
            </time>
          )}
          <h3 className="display">{post.title}</h3>
          {post.excerpt && post.excerpt !== post.title && <p className="post-excerpt">{post.excerpt}</p>}
          <span className="post-more" aria-hidden="true">
            Ver publicación →
          </span>
        </div>
      </Link>
    </article>
  );
}
