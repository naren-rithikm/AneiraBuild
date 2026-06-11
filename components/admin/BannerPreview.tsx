'use client';

import { cleanCmsHtmlPreview } from '@/lib/cms/sanitize-preview';
import type { CmsBanner } from '@/lib/cms/types';

/**
 * Client-side mirror of `BannerView` (private to components/banners/BannerSlot.tsx).
 * Used in the admin editor to give merchandisers a faithful WYSIWYG preview of
 * each banner as they edit it. Uses `cleanCmsHtmlPreview` (client-safe) instead
 * of the `'server-only'` `cleanCmsHtml`. Uses `<a>` rather than `<Link>` since
 * this is preview-only and never participates in client-side navigation.
 */
export default function BannerPreview({ banner }: { banner: CmsBanner }) {
  const surfaceClass = `banner banner--${banner.surface} banner--${banner.variant} banner--slot-${banner.slot}`;
  const textClass = `banner-text banner-text--${banner.textColor}`;

  if (banner.variant === 'image') {
    return (
      <aside className={surfaceClass} data-banner-slot={banner.slot}>
        {banner.image && (
          <div
            className="banner-bg"
            aria-hidden="true"
            style={{ backgroundImage: `url('${banner.image}')` }}
          />
        )}
        <div className="banner-overlay" aria-hidden="true" />
        <div className={'banner-inner ' + textClass}>
          {banner.eyebrow && <span className="banner-eyebrow">{banner.eyebrow}</span>}
          {banner.titleHtml && (
            <h3
              className="banner-title"
              dangerouslySetInnerHTML={{ __html: cleanCmsHtmlPreview(banner.titleHtml) }}
            />
          )}
          {banner.body && <p className="banner-body">{banner.body}</p>}
          {banner.ctaText && banner.ctaHref && (
            <a className="banner-cta" href={banner.ctaHref}>
              {banner.ctaText} <span aria-hidden="true">→</span>
            </a>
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
              dangerouslySetInnerHTML={{ __html: cleanCmsHtmlPreview(banner.titleHtml) }}
            />
          )}
          {banner.body && <p className="banner-body">{banner.body}</p>}
          {banner.ctaText && banner.ctaHref && (
            <a className="banner-cta" href={banner.ctaHref}>
              {banner.ctaText} <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
      </aside>
    );
  }

  return (
    <aside className={surfaceClass} data-banner-slot={banner.slot}>
      <div className={'banner-inner ' + textClass}>
        <span className="banner-body">{banner.body || banner.eyebrow}</span>
        {banner.ctaText && banner.ctaHref && (
          <a className="banner-cta-inline" href={banner.ctaHref}>
            {banner.ctaText} <span aria-hidden="true">→</span>
          </a>
        )}
      </div>
    </aside>
  );
}
