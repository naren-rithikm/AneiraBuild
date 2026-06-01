export type Spec = { label: string; value: string };

export type FEVariant = {
  /** Shopify GID (gid://shopify/ProductVariant/...). In static-fallback
   * mode this is a synthetic `stub:` GID — cart actions will reject it,
   * which is correct: no real cart can be created against fake variants. */
  id: string;
  title: string;
  available: boolean;
  /** Price in rupees. Falls back to product.price when variants share price. */
  price?: number;
};

export type FEProduct = {
  id: string;
  name: string;
  collection: string;
  collectionKey: 'everyday-gold' | 'bridal-gold' | 'lab-diamond' | 'silver';
  price: number;
  images: string[];
  description: string;
  specs: Spec[];
  sizes?: string[];
  related?: string[];
  /** All purchasable variants. At minimum a single default variant. */
  variants: FEVariant[];
  /** Default variantId — the one to add to cart when the user hasn't
   * picked a specific option. Always the first variant. */
  defaultVariantId: string;
};
