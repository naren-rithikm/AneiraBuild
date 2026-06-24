import type { FEProduct } from '@/lib/catalog-types';

/**
 * Recently-viewed products — a per-visitor list kept in localStorage (no
 * account or server needed). The PDP records each view; the homepage reads it
 * to replace the Signature grid with the shopper's own browsing history,
 * falling back to Signature picks when there's nothing yet.
 *
 * We store just the fields a product card needs, so the homepage can render
 * without re-fetching from Shopify.
 */
export type RecentItem = {
  id: string;
  name: string;
  collection: string;
  collectionKey: FEProduct['collectionKey'];
  price: number;
  compareAtPrice?: number;
  images: string[];
  defaultVariantId?: string;
};

const KEY = 'aneira.recentlyViewed';
const MAX = 8;

export function getRecentlyViewed(): RecentItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? (arr as RecentItem[]) : [];
  } catch {
    return [];
  }
}

/** Record a product view: move it to the front, dedupe by id, cap the list. */
export function recordView(item: RecentItem): void {
  if (typeof window === 'undefined') return;
  try {
    const next = [item, ...getRecentlyViewed().filter((r) => r.id !== item.id)].slice(
      0,
      MAX
    );
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full / unavailable — non-critical */
  }
}
