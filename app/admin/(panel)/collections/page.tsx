import CollectionsEditor from '@/components/admin/CollectionsEditor';
import { getCollections } from '@/lib/cms/public';

export default async function CollectionsPage() {
  return <CollectionsEditor initial={await getCollections()} />;
}
