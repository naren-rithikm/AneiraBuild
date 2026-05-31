export type Spec = { label: string; value: string };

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
};
