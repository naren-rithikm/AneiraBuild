import { getBannerForSlot } from '@/lib/cms/banners';
import AnnouncementBar from './AnnouncementBar';

/**
 * Server-component wrapper around `<AnnouncementBar>`. Reads the active
 * `announce` banner from CMS and hands it to the client component, which
 * owns dismissal state.
 */
export default async function AnnouncementBarSlot() {
  const banner = await getBannerForSlot('announce');
  return <AnnouncementBar banner={banner} />;
}
