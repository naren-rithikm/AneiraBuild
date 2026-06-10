import { readCms } from '@/lib/cms/store';
import EditsEditor from '@/components/admin/EditsEditor';

export const dynamic = 'force-dynamic';

export default async function EditsAdminPage() {
  const cms = await readCms();
  return <EditsEditor initial={cms.edits ?? []} />;
}
