import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

/** The brand's Instagram handle (no leading @). */
export const INSTAGRAM_HANDLE = 'aneirabyltm';
export const INSTAGRAM_URL = `https://instagram.com/${INSTAGRAM_HANDLE}`;

export type IgPost = {
  id: string;
  imageUrl: string;
  permalink: string;
  caption?: string;
};

/**
 * Fetch the latest Instagram posts for the "Follow Along" grid.
 *
 * Uses the Instagram Graph API `me/media` endpoint with a long-lived access
 * token (set `INSTAGRAM_ACCESS_TOKEN` in env). Returns null when no token is
 * configured or the call fails — callers then fall back to the static grid.
 * Cached for an hour so the homepage stays edge-cacheable.
 *
 * Getting a token (one-time, in the Meta/Facebook developer console):
 *   1. Connect the @aneirabyltm Instagram account as a Business/Creator
 *      account linked to a Facebook Page.
 *   2. Create an app, add the Instagram Graph API, and generate a long-lived
 *      user access token with `instagram_basic` permission.
 *   3. Set it as INSTAGRAM_ACCESS_TOKEN in Vercel (refresh every ~60 days).
 */
export async function getInstagramFeed(limit = 6): Promise<IgPost[] | null> {
  const token = env.INSTAGRAM_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const url =
      `https://graph.instagram.com/me/media?fields=` +
      `id,media_type,media_url,thumbnail_url,permalink,caption` +
      `&limit=${limit}&access_token=${token}`;
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) {
      logger.warn({ status: res.status }, 'instagram: feed fetch failed');
      return null;
    }
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        media_type?: string;
        media_url?: string;
        thumbnail_url?: string;
        permalink?: string;
        caption?: string;
      }>;
    };
    const posts = (json.data ?? [])
      .map((m) => ({
        id: m.id,
        imageUrl: m.media_type === 'VIDEO' ? m.thumbnail_url ?? '' : m.media_url ?? '',
        permalink: m.permalink ?? '',
        caption: m.caption,
      }))
      .filter((p) => p.imageUrl && p.permalink)
      .slice(0, limit);
    return posts.length > 0 ? posts : null;
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'instagram: feed fetch error'
    );
    return null;
  }
}
