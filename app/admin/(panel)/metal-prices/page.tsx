import RefreshPricesButton from '@/components/admin/RefreshPricesButton';

export const dynamic = 'force-dynamic';

// Metal/stone rates now live in the Shopify `metal_rates` metaobject
// (Content → Metaobjects → metal_rates) so a single edit updates every
// product's computed price. This admin screen is intentionally a pointer to
// that source of truth rather than a second editor that could drift from it.
export default function MetalPricesPage() {
  return (
    <div style={{ maxWidth: 640, lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>Metal &amp; stone rates</h1>
      <p>
        Daily rates are managed in Shopify, not here. Open{' '}
        <strong>Content → Metaobjects → metal_rates</strong> and edit the single
        entry. Keys: <code>gold_24</code>, <code>gold_22</code>,{' '}
        <code>gold_18</code>, <code>silver</code>, <code>lab_diamond_rate</code>{' '}
        (₹ per gram; lab-diamond is ₹ per carat).
      </p>
      <p style={{ color: '#666' }}>
        Changing a rate once updates the price breakdown on every product that
        uses it. Make sure the entry is <strong>Active</strong> and has
        Storefront API access enabled.
      </p>
      <p style={{ color: '#666' }}>
        Prices refresh on their own within a minute. To see a rate change{' '}
        <strong>immediately</strong>, click below after saving in Shopify:
      </p>
      <RefreshPricesButton />
    </div>
  );
}
