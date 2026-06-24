/**
 * "Buy It Now" buffer — a single item the shopper wants to check out directly,
 * kept separate from the main cart. Stored in localStorage so the dedicated
 * /checkout?mode=buynow page survives a refresh.
 */
export type BuyNowItem = {
  id: string;
  name: string;
  image: string;
  price: number;
  qty: number;
  size?: string;
  variantId?: string;
};

const KEY = 'aneira.buyNow';

export function setBuyNow(item: BuyNowItem): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(item));
  } catch {
    /* storage unavailable */
  }
}

export function getBuyNow(): BuyNowItem | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BuyNowItem) : null;
  } catch {
    return null;
  }
}

export function clearBuyNow(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
