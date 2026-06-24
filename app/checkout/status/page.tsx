import { Suspense } from 'react';
import CheckoutStatusView from '@/components/CheckoutStatusView';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Payment status — Aneira',
  robots: { index: false, follow: false },
};

export default function CheckoutStatusPage() {
  return (
    <Suspense fallback={null}>
      <CheckoutStatusView />
    </Suspense>
  );
}
