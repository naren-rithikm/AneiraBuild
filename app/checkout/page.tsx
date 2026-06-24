import CheckoutView from '@/components/CheckoutView';
import { isCashfreeConfigured } from '@/lib/cashfree/client';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Checkout — Aneira',
  // A transactional page — keep it out of search results.
  robots: { index: false, follow: false },
};

export default function CheckoutPage({
  searchParams,
}: {
  searchParams?: { mode?: string };
}) {
  return (
    <CheckoutView
      paymentConfigured={isCashfreeConfigured()}
      buyNow={searchParams?.mode === 'buynow'}
    />
  );
}
