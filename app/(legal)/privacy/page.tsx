import LegalPage from '@/components/legal/LegalPage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Privacy Policy — Aneira',
  description: 'How we collect, use, and protect your data.',
  alternates: { canonical: '/privacy' }
};

export default async function PrivacyPage() {
  return <LegalPage slug="privacy" />;
}
