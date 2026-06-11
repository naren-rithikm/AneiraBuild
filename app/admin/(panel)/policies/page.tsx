import { readCms } from '@/lib/cms/store';
import PoliciesEditor from '@/components/admin/PoliciesEditor';

const POLICY_DEFAULTS = [
  { slug: 'privacy' as const, title: 'Privacy Policy' },
  { slug: 'terms' as const, title: 'Terms of Service' },
  { slug: 'returns' as const, title: 'Returns' },
  { slug: 'shipping' as const, title: 'Shipping' },
  { slug: 'refund' as const, title: 'Refund Policy' },
  { slug: 'cookies' as const, title: 'Cookies' },
];

export const dynamic = 'force-dynamic';

export default async function PoliciesAdminPage() {
  const cms = await readCms();
  const existing = cms.policies ?? [];
  // Hydrate to 6-slot fixed shape — missing policies show up with empty body.
  const initial = POLICY_DEFAULTS.map((d) => {
    const found = existing.find((p) => p.slug === d.slug);
    return (
      found ?? {
        slug: d.slug,
        title: d.title,
        lastUpdated: '',
        bodyHtml: '',
      }
    );
  });
  return <PoliciesEditor initial={initial} />;
}
