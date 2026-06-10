import BannersEditor from '@/components/admin/BannersEditor';
import { getAllBanners } from '@/lib/cms/banners';

export const dynamic = 'force-dynamic';

export default async function BannersPage() {
  const initial = await getAllBanners();
  return <BannersEditor initial={initial} />;
}
