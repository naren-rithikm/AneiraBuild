import LegalPage from '@/components/legal/LegalPage';

export const revalidate = 3600;
export const metadata = {
  title: 'Cookies — Aneira',
  description: 'What cookies we use and how to manage them.',
  alternates: { canonical: '/cookies' }
};

export default async function CookiesPage() {
  return <LegalPage slug="cookies" />;
}
