import LegalPage from '@/components/legal/LegalPage';

export const revalidate = 3600;
export const metadata = {
  title: 'Privacy Policy — Aneira',
  description: 'How we collect, use, and protect your data.',
  alternates: { canonical: '/privacy' }
};

export default async function PrivacyPage() {
  return <LegalPage slug="privacy" />;
}
