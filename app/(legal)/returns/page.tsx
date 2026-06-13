import LegalPage from '@/components/legal/LegalPage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Returns & Exchange — Aneira',
  description: 'Our 15-day returns policy and how to initiate a return.',
  alternates: { canonical: '/returns' }
};

export default async function ReturnsPage() {
  return <LegalPage slug="returns" />;
}
