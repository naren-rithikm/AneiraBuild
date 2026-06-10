import 'server-only';
import { readCms } from './store';
import type { BannerSlot, CmsBanner, CollectionKey } from './types';

/**
 * Returns the first enabled, in-window banner for a slot (and optional
 * collection key for `plp-top`). Returns null when nothing matches.
 *
 * The CMS stores banners as a flat array on `cms.banners`. We never
 * surface all candidates — only the first match, so the site has a
 * single, deterministic banner per slot at any moment in time.
 */
export async function getBannerForSlot(
  slot: BannerSlot,
  ctx: { collectionKey?: CollectionKey } = {}
): Promise<CmsBanner | null> {
  const cms = await readCms();
  const banners = cms.banners ?? [];
  if (banners.length === 0) return null;

  const now = Date.now();
  for (const b of banners) {
    if (b.slot !== slot) continue;
    if (!b.enabled) continue;
    if (b.validFrom && Date.parse(b.validFrom) > now) continue;
    if (b.validUntil && Date.parse(b.validUntil) < now) continue;
    if (
      slot === 'plp-top' &&
      ctx.collectionKey &&
      b.collectionKey &&
      b.collectionKey !== ctx.collectionKey
    ) {
      continue;
    }
    return b;
  }
  return null;
}

/** Returns ALL banners (admin-side use — for the editor table). */
export async function getAllBanners(): Promise<CmsBanner[]> {
  const cms = await readCms();
  return cms.banners ?? [];
}
