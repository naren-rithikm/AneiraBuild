import Link from 'next/link';
import { cleanCmsHtml } from '@/lib/cms/sanitize';
import { getBannerForSlot } from '@/lib/cms/banners';
import type { BannerSlot as Slot, CmsBanner, CollectionKey } from '@/lib/cms/types';

/**
 * Renders a CMS-driven banner into a named slot. Server component — pulls
 * fresh content per request via `readCms` (which caches via Supabase /
 * filesystem). Returns `null` (no DOM at all) when no banner is active for
 * the slot, so insertion sites can safely place it without flicker.
 */
export default async function BannerSlot({
  slot,
  collectionKey
}: {
  slot: Slot;
  collectionKey?: CollectionKey;
}) {
  const banner = await getBannerForSlot(slot, { collectionKey });
  if (!banner) return null;
  return <BannerView banner={banner} />;
}

function BannerView({ banner }: { banner: CmsBanner }) {
  const surfaceClass = `banner banner--${banner.surface} banner--${banner.variant} banner--slot-${banner.slot}`;
  const textClass = `banner-text banner-text--${banner.textColor}`;

  if (banner.variant === 'image' && banner.image) {
    return (
      <aside className={surfaceClass} data-banner-slot={banner.slot}>
        <div
          className="banner-bg"
          aria-hidden="true"
          style={{ backgroundImage: `url('${banner.image}')` }}
        />
        <div className="banner-overlay" aria-hidden="true" />
        <div className={'banner-inner ' + textClass}>
          {banner.eyebrow && <span className="banner-eyebrow">{banner.eyebrow}</span>}
          {banner.titleHtml && (
            <h3
              className="banner-title"
              dangerouslySetInnerHTML={{ __html: cleanCmsHtml(banner.titleHtml) }}
            />
          )}
          {banner.body && <p className="banner-body">{banner.body}</p>}
          {banner.ctaText && banner.ctaHref && (
            <Link className="banner-cta" href={banner.ctaHref}>
              {banner.ctaText} <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </aside>
    );
  }

  if (banner.variant === 'rich') {
    return (
      <aside className={surfaceClass} data-banner-slot={banner.slot}>
        <div className={'banner-inner ' + textClass}>
          {banner.eyebrow && <span className="banner-eyebrow">{banner.eyebrow}</span>}
          {banner.titleHtml && (
            <h3
              className="banner-title"
              dangerouslySetInnerHTML={{ __html: cleanCmsHtml(banner.titleHtml) }}
            />
          )}
          {banner.body && <p className="banner-body">{banner.body}</p>}
          {banner.ctaText && banner.ctaHref && (
            <Link className="banner-cta" href={banner.ctaHref}>
              {banner.ctaText} <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </aside>
    );
  }

  // minimal
  return (
    <aside className={surfaceClass} data-banner-slot={banner.slot}>
      <div className={'banner-inner ' + textClass}>
        <span className="banner-body">{banner.body || banner.eyebrow}</span>
        {banner.ctaText && banner.ctaHref && (
          <Link className="banner-cta-inline" href={banner.ctaHref}>
            {banner.ctaText} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
