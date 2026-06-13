import LegalPage from '@/components/legal/LegalPage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Shipping — Aneira',
  description: 'Insured shipping across India and same-day delivery in Chennai.',
  alternates: { canonical: '/shipping' }
};

export default async function ShippingPage() {
  return <LegalPage slug="shipping" />;
}
