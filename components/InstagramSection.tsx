import Image from 'next/image';
import { INSTAGRAM_HANDLE, INSTAGRAM_URL, type IgPost } from '@/lib/instagram/feed';

// Static fallback tiles shown when no Instagram token is configured.
const FALLBACK_IMAGES = [
  'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=700&q=80&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=700&q=80&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1535632787350-4e68ef0ac584?w=700&q=80&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?w=700&q=80&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?w=700&q=80&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1599643477877-530eb83abc8e?w=700&q=80&auto=format&fit=crop',
];

const IG_ICON = (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
    <rect x="2" y="2" width="18" height="18" rx="4" stroke="white" strokeWidth="1.4" />
    <circle cx="11" cy="11" r="4.2" stroke="white" strokeWidth="1.4" />
    <circle cx="16.5" cy="5.5" r="1" fill="white" />
  </svg>
);

/**
 * Homepage "Follow Along" Instagram grid. Renders real posts when a feed is
 * supplied (via the Instagram Graph API), otherwise a static fallback grid.
 */
export default function InstagramSection({ posts }: { posts: IgPost[] | null }) {
  const tiles =
    posts && posts.length > 0
      ? posts.map((p) => ({ key: p.id, href: p.permalink, image: p.imageUrl }))
      : FALLBACK_IMAGES.map((image, i) => ({ key: String(i), href: INSTAGRAM_URL, image }));

  return (
    <section className="instagram">
      <div className="container">
        <div
          className="section-head reveal"
          style={{
            justifyContent: 'center',
            textAlign: 'center',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span className="label">Follow Along</span>
          <h2 className="h-display" style={{ textAlign: 'center' }}>
            <em>@{INSTAGRAM_HANDLE}</em>
          </h2>
          <a
            className="link"
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noreferrer"
            style={{ marginTop: 14 }}
          >
            Open Instagram <span>→</span>
          </a>
        </div>

        {/* Audit fix — was rendering each tile via inline
            `style={{ backgroundImage: url(...) }}` against the raw
            fbcdn.net URL, which leaked visitor IP + referer to
            Meta on every page view + skipped Next.js's AVIF/WebP
            transcoding. Switched to <Image fill> which proxies
            the bytes through our domain (next/image), gives
            AVIF/WebP + responsive sizes, and stops the Meta
            cookie-set side-effect. */}
        <div className="ig-grid">
          {tiles.map((t, i) => (
            <a
              key={t.key}
              className="ig-tile reveal"
              data-delay={Math.floor(i / 2) + 1}
              href={t.href}
              target="_blank"
              rel="noreferrer"
              aria-label="View on Instagram"
            >
              <Image
                src={t.image}
                alt=""
                fill
                sizes="(max-width: 640px) 33vw, (max-width: 1024px) 22vw, 220px"
                className="ig-tile-img"
              />
              <div className="ig-tile-overlay">{IG_ICON}</div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
