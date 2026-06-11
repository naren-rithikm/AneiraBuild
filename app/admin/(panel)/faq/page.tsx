import { readCms } from '@/lib/cms/store';
import FaqEditor from '@/components/admin/FaqEditor';

export const dynamic = 'force-dynamic';

export default async function FaqAdminPage() {
  const cms = await readCms();
  return <FaqEditor initial={cms.faq ?? []} />;
}
