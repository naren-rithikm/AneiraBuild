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
 * Persists an uploaded file to /public/uploads and returns its public URL.
 * `safeName` is sanitised; a short prefix keeps names unique without needing
 * Math.random (unavailable in some runtimes — we use the byte length + time).
 */
export async function saveUpload(
  file: File,
  prefix: string
): Promise<string> {
  await ensureDirs();
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = (file.name.split('.').pop() || 'jpg')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 5);
  const base = prefix.replace(/[^a-z0-9-]/gi, '-').toLowerCase().slice(0, 40);
  const stamp = `${Date.now().toString(36)}-${bytes.length.toString(36)}`;
  const filename = `${base}-${stamp}.${ext || 'jpg'}`;
  await fs.writeFile(path.join(UPLOADS_DIR, filename), bytes);
  return `/uploads/${filename}`;
}
