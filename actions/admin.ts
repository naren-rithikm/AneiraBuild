'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  ADMIN_COOKIE,
  createAdminToken,
  getAdminPassword,
  verifyAdminToken
} from '@/lib/cms/auth';
import { readCms, saveUpload, updateCms } from '@/lib/cms/store';
import type {
  CmsCollectionCard,
  CmsHero,
  CmsJournal,
  CmsMetalPrices,
  CmsProduct,
  CmsTestimonial,
  CmsTrustItem
} from '@/lib/cms/types';

// ── auth ────────────────────────────────────────────────────────────────

export async function loginAction(
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (password !== getAdminPassword()) {
    return { ok: false, error: 'Incorrect password.' };
  }
  const token = await createAdminToken();
  cookies().set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 7
  });
  return { ok: true };
}

export async function logoutAction(): Promise<void> {
  cookies().delete(ADMIN_COOKIE);
  redirect('/admin/login');
}

async function requireAdmin(): Promise<void> {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!(await verifyAdminToken(token))) {
    throw new Error('Not authorised.');
  }
}

// Refresh every public surface that reads CMS content.
function revalidatePublic() {
  revalidatePath('/');
  revalidatePath('/shop');
  revalidatePath('/shop/[filter]', 'page');
  revalidatePath('/product/[id]', 'page');
}

// ── image upload ─────────────────────────────────────────────────────────

export async function uploadImageAction(
  formData: FormData
): Promise<{ url?: string; error?: string }> {
  await requireAdmin();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'No file provided.' };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { error: 'Image must be under 8 MB.' };
  }
  const prefix = (formData.get('prefix') as string) || 'img';
  const url = await saveUpload(file, prefix);
  return { url };
}

// ── products ───────────────────────────────────────────────────────────

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export type ProductInput = Omit<CmsProduct, 'createdAt'> & { createdAt?: string };

export async function saveProductAction(
  input: ProductInput
): Promise<{ ok: boolean; id: string; error?: string }> {
  await requireAdmin();
  if (!input.name.trim()) return { ok: false, id: '', error: 'Name is required.' };

  const id = input.id?.trim() || slugify(input.name);
  const data = await readCms();
  const existing = data.products.find((p) => p.id === id);

  const product: CmsProduct = {
    id,
    name: input.name.trim(),
    collection: input.collection,
    collectionKey: input.collectionKey,
    price: Number(input.price) || 0,
    description: input.description ?? '',
    coverImage: input.coverImage ?? '',
    images: input.images ?? [],
    specs: (input.specs ?? []).filter((s) => s.label.trim() || s.value.trim()),
    sizes: (input.sizes ?? []).filter((s) => s.trim()),
    signature: Boolean(input.signature),
    related: input.related ?? [],
    createdAt: existing?.createdAt ?? new Date().toISOString()
  };

  await updateCms((d) => ({
    ...d,
    products: existing
      ? d.products.map((p) => (p.id === id ? product : p))
      : [product, ...d.products]
  }));
  revalidatePublic();
  return { ok: true, id };
}

export async function deleteProductAction(id: string): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({
    ...d,
    products: d.products.filter((p) => p.id !== id)
  }));
  revalidatePublic();
}

// ── site content (whole-list saves keep the editors simple) ──────────────

export async function saveHeroAction(hero: CmsHero): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({ ...d, hero }));
  revalidatePath('/');
}

export async function saveJournalsAction(journals: CmsJournal[]): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({ ...d, journals }));
  revalidatePath('/');
}

export async function saveTestimonialsAction(
  testimonials: CmsTestimonial[]
): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({ ...d, testimonials }));
  revalidatePath('/');
}

export async function saveCollectionsAction(
  collections: CmsCollectionCard[]
): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({ ...d, collections }));
  revalidatePath('/');
}

export async function saveTrustAction(trust: CmsTrustItem[]): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({ ...d, trust }));
  revalidatePath('/');
}

export async function saveMetalPricesAction(
  prices: Omit<CmsMetalPrices, 'updatedAt'>
): Promise<void> {
  await requireAdmin();
  await updateCms((d) => ({
    ...d,
    metalPrices: { ...prices, updatedAt: new Date().toISOString() }
  }));
  revalidatePath('/', 'layout');
}
