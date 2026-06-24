'use client';

import { useRef } from 'react';
import type { CmsTestimonial } from '@/lib/cms/types';

const Stars = () => (
  <>
    {Array.from({ length: 5 }).map((_, i) => (
      <svg key={i} width={14} height={14} viewBox="0 0 18 18" fill="#C9A961">
        <path d="m9 1 2.5 5.2 5.7.5-4.3 3.8 1.3 5.6L9 13.2 3.8 16l1.3-5.6L.8 6.7l5.7-.5L9 1Z" />
      </svg>
    ))}
  </>
);

/**
 * Horizontal review carousel — keeps the reviews to one compact row the
 * shopper scrolls through one card at a time (swipe or the arrow buttons),
 * instead of a tall grid.
 */
export default function TestimonialsCarousel({
  testimonials,
}: {
  testimonials: CmsTestimonial[];
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: number) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>('.testimonial');
    const step = card ? card.offsetWidth + 24 : el.clientWidth * 0.85;
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <div className="testimonial-carousel">
      <button
        type="button"
        className="tc-arrow tc-arrow--prev"
        onClick={() => scroll(-1)}
        aria-label="Previous reviews"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M11 4 6 9l5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className="testimonial-track" ref={trackRef}>
        {testimonials.map((t) => (
          <article key={t.id} className="testimonial">
            <div className="testimonial-stars" aria-label="5 stars">
              <Stars />
            </div>
            <p className="testimonial-quote">{t.quote}</p>
            <div className="testimonial-meta">
              <div
                className="testimonial-avatar"
                style={{ backgroundImage: `url('${t.avatar}')` }}
              />
              <div>
                <div className="testimonial-name">{t.name}</div>
                <div className="testimonial-context">{t.context}</div>
              </div>
            </div>
          </article>
        ))}
      </div>

      <button
        type="button"
        className="tc-arrow tc-arrow--next"
        onClick={() => scroll(1)}
        aria-label="Next reviews"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path d="M7 4l5 5-5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
