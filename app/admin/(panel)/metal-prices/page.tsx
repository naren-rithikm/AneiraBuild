import MetalPricesEditor from '@/components/admin/MetalPricesEditor';
import { getMetalPrices } from '@/lib/cms/public';

const DEFAULT = { gold24: 7800, gold22: 7150, gold18: 5850, silver: 95, show: false };

export default async function MetalPricesPage() {
  const current = await getMetalPrices();
  const initial = current
    ? { gold24: current.gold24, gold22: current.gold22, gold18: current.gold18, silver: current.silver, show: current.show }
    : DEFAULT;
  return <MetalPricesEditor initial={initial} />;
}
