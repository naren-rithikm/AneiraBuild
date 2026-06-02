import TrustEditor from '@/components/admin/TrustEditor';
import { getTrust } from '@/lib/cms/public';

export default async function TrustPage() {
  return <TrustEditor initial={await getTrust()} />;
}
