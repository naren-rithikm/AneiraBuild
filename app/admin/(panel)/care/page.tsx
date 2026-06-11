import { readCms } from '@/lib/cms/store';
import CareEditor from '@/components/admin/CareEditor';

export const dynamic = 'force-dynamic';

export default async function CareAdminPage() {
  const cms = await readCms();
  return <CareEditor initial={cms.care ?? []} />;
}
