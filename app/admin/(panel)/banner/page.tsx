import HeroEditor from '@/components/admin/HeroEditor';
import { getHero } from '@/lib/cms/public';

export default async function BannerPage() {
  return <HeroEditor initial={await getHero()} />;
}
