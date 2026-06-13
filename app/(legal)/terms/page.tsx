import LegalPage from '@/components/legal/LegalPage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Terms of Service — Aneira',
  description: 'The terms that govern your purchase and use of aneira.co.',
  alternates: { canonical: '/terms' }
};

export default async function TermsPage() {
  return <LegalPage slug="terms" />;
}
