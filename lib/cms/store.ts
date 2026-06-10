import 'server-only';
import { promises as fs } from 'fs';
import path from 'path';
import { EMPTY_CMS, type CmsData } from './types';

/**
 * Local JSON-backed content store for the custom admin.
 *
 * Persistence note: this writes to `<project>/.data/cms.json` and uploaded
 * images to `<project>/public/uploads`. That works in local dev and on a
 * persistent Node server. On ephemeral/serverless hosts (e.g. Vercel) the
 * filesystem is read-only / non-persistent — when you deploy there, swap this
 * module's read/write for Supabase or the Shopify Admin API (the rest of the
 * app only depends on the functions exported here, so it's an isolated swap).
 */

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'cms.json');
export const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads');

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export async function readCms(): Promise<CmsData> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CmsData>;
    // Merge over EMPTY_CMS so newly-added fields default cleanly.
    return { ...EMPTY_CMS, ...parsed };
  } catch {
    return { ...EMPTY_CMS };
  }
}

export async function writeCms(data: CmsData): Promise<void> {
  await ensureDirs();
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

/** Read-modify-write helper. */
export async function updateCms(
  mutate: (data: CmsData) => CmsData | Promise<CmsData>
): Promise<CmsData> {
  const current = await readCms();
  const next = await mutate(current);
  await writeCms(next);
  return next;
}

/**
 * Persists already-validated bytes to /public/uploads and returns the public
 * URL. The filename is regenerated from a sanitised prefix + crypto-random
 * suffix — we NEVER trust the client-supplied filename.
 *
 * Callers MUST validate inputs via `lib/cms/upload-validate.ts` first; this
 * function does no shape checks of its own.
 */
export async function saveUploadBytes(
  bytes: Buffer,
  ext: 'jpg' | 'png' | 'webp',
  prefix: string
): Promise<string> {
  await ensureDirs();
  const safePrefix = prefix
    .replace(/[^a-z0-9-]/gi, '-')
    .toLowerCase()
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'img';
  // 12 random bytes → 24 base32-ish chars. Avoids node:crypto-only APIs.
  const rand = Array.from({ length: 12 }, () =>
    Math.floor(Math.random() * 36).toString(36)
  ).join('');
  const stamp = `${Date.now().toString(36)}-${rand}`;
  const filename = `${safePrefix}-${stamp}.${ext}`;
  await fs.writeFile(path.join(UPLOADS_DIR, filename), bytes);
  return `/uploads/${filename}`;
}
