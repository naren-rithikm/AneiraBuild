import { readCms } from '@/lib/cms/store';
import AtelierEditor from '@/components/admin/AtelierEditor';

export const dynamic = 'force-dynamic';

export default async function AtelierAdminPage() {
  const cms = await readCms();
  return <AtelierEditor initial={cms.atelier} />;
}
