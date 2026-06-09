import JournalsEditor from '@/components/admin/JournalsEditor';
import { getJournals } from '@/lib/cms/public';

export default async function JournalsPage() {
  return <JournalsEditor initial={await getJournals()} />;
}
