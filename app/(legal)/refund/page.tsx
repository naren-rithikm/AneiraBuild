import LegalPage from '@/components/legal/LegalPage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Refund Policy — Aneira',
  description: 'How refunds are processed once a return is verified.',
  alternates: { canonical: '/refund' }
};

export default async function RefundPage() {
  return <LegalPage slug="refund" />;
}
