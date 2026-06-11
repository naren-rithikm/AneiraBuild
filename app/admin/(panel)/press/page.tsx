import { readCms } from '@/lib/cms/store';
import PressEditor from '@/components/admin/PressEditor';

export const dynamic = 'force-dynamic';

export default async function PressAdminPage() {
  const cms = await readCms();
  return <PressEditor initial={cms.press} />;
}
