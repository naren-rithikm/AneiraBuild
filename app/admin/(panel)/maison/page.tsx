import { readCms } from '@/lib/cms/store';
import MaisonEditor from '@/components/admin/MaisonEditor';

export const dynamic = 'force-dynamic';

export default async function MaisonAdminPage() {
  const cms = await readCms();
  return <MaisonEditor initial={cms.maison} />;
}
