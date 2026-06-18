import PricingEditor from '@/components/admin/PricingEditor';
import { readMetalRatesForAdmin } from '@/actions/pricing';

export const dynamic = 'force-dynamic';

export default async function MetalPricesPage() {
  const initial = await readMetalRatesForAdmin();
  return <PricingEditor initial={initial} />;
}
