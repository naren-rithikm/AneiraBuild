import type { CmsMetalPrices } from '@/lib/cms/types';

const fmt = (n: number) => '₹' + n.toLocaleString('en-IN');

/** Thin site-wide rate strip. Hidden unless enabled in /admin/metal-prices. */
export default function MetalPriceBar({
  prices
}: {
  prices: CmsMetalPrices | null;
}) {
  if (!prices || !prices.show) return null;

  return (
    <div className="rate-bar" role="status" aria-label="Today's metal rates">
      <div className="rate-bar-track">
        <span className="rate-bar-lead">Today&rsquo;s Rates</span>
        <span>24K Gold {fmt(prices.gold24)}/g</span>
        <span>22K Gold {fmt(prices.gold22)}/g</span>
        <span>18K Gold {fmt(prices.gold18)}/g</span>
        <span>Silver {fmt(prices.silver)}/g</span>
      </div>
    </div>
  );
}
