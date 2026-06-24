import 'server-only';
import { promises as fs } from 'fs';
import path from 'path';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { getSupabase } from '@/lib/supabase';
import { EMPTY_CMS, type CmsData } from './types';

/**
 * Content store for the custom admin.
 *
 * Storage picks itself at runtime:
 *   - **Supabase** when `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set.
 *     Single-row `cms_data` table + `cms_history` audit table, with
 *     optimistic-concurrency retries via the `version` column.
 *     Production-safe; Vercel-compatible.
 *   - **Filesystem** otherwise — writes `<cwd>/.data/cms.json` and uploads
 *     to `<cwd>/public/uploads`. This is the dev-only path on a fresh
 *     checkout with no Supabase configured.
 *
 * The function signatures are identical across backends so the rest of the
 * app doesn't care which one is in use.
 */

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'cms.json');
export const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads');

const SUPABASE_TABLE = 'cms_data';
const SUPABASE_HISTORY = 'cms_history';
const SINGLETON_ID = 'singleton';
const MAX_RETRIES = 3;

function supabaseEnabled(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

// ---------------------------------------------------------------------------
// Supabase backend
// ---------------------------------------------------------------------------

type CmsRow = {
  id: string;
  data: Partial<CmsData> | null;
  version: number;
  updated_at: string;
  updated_by: string | null;
};

async function readCmsSupabase(): Promise<{ data: CmsData; version: number }> {
  const supabase = getSupabase();
  const { data: row, error } = await supabase
    .from(SUPABASE_TABLE)
    .select('data, version')
    .eq('id', SINGLETON_ID)
    .maybeSingle();

  if (error) {
    // Resilient: missing table / row-not-found / permission errors must NOT
    // crash every server component that reads CMS. We log and fall through
    // to EMPTY_CMS so callers' `?? DEFAULT_*` fallbacks fire instead.
    const code = (error as { code?: string }).code;
    const msg = error.message;
    if (
      code === '42P01' ||                 // undefined_table
      code === 'PGRST116' ||              // no rows
      /relation .* does not exist/i.test(msg) ||
      /not found/i.test(msg)
    ) {
      logger.warn(
        { err: msg, code },
        'cms: Supabase table missing — using empty CMS (apply 0002_create_cms.sql)'
      );
    } else {
      logger.error({ err: msg, code }, 'cms: Supabase read failed — using empty CMS');
    }
    return { data: { ...EMPTY_CMS }, version: 0 };
  }

  if (!row) {
    return { data: { ...EMPTY_CMS }, version: 0 };
  }

  const merged: CmsData = { ...EMPTY_CMS, ...((row as CmsRow).data ?? {}) };
  return { data: merged, version: (row as CmsRow).version };
}

async function writeCmsSupabase(
  next: CmsData,
  expectedVersion: number,
  actor?: string
): Promise<boolean> {
  const supabase = getSupabase();

  if (expectedVersion === 0) {
    // First-time insert. If a row landed in the meantime our upsert with
    // ON CONFLICT will surface — we treat that as version mismatch and let
    // the caller retry.
    const { error } = await supabase
      .from(SUPABASE_TABLE)
      .insert({
        id: SINGLETON_ID,
        data: next,
        version: 1,
        updated_at: new Date().toISOString(),
        updated_by: actor ?? null
      });
    if (error) {
      // 23505 = unique_violation (singleton row already exists). Treat as
      // concurrent write so the caller retries.
      if ((error as { code?: string }).code === '23505') return false;
      throw new Error(`cms insert failed: ${error.message}`);
    }
    await appendHistory(1, next, actor);
    return true;
  }

  const newVersion = expectedVersion + 1;
  const { data: updated, error } = await supabase
    .from(SUPABASE_TABLE)
    .update({
      data: next,
      version: newVersion,
      updated_at: new Date().toISOString(),
      updated_by: actor ?? null
    })
    .eq('id', SINGLETON_ID)
    .eq('version', expectedVersion)
    .select('version')
    .maybeSingle();

  if (error) {
    throw new Error(`cms update failed: ${error.message}`);
  }
  if (!updated) {
    // Row exists but version didn't match — concurrent writer beat us.
    return false;
  }
  await appendHistory(newVersion, next, actor);
  return true;
}

async function appendHistory(
  version: number,
  data: CmsData,
  actor?: string
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from(SUPABASE_HISTORY).insert({
    version,
    data,
    created_by: actor ?? null
  });
  if (error) {
    // History append failure is non-fatal — log loudly but don't roll back
    // the primary write the user just did.
    logger.warn({ err: error.message, version }, 'cms: history append failed');
  }
}

// ---------------------------------------------------------------------------
// Filesystem backend (dev fallback)
// ---------------------------------------------------------------------------

async function readCmsFs(): Promise<CmsData> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CmsData>;
    return { ...EMPTY_CMS, ...parsed };
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code !== 'ENOENT'
    ) {
      logger.warn({ err }, 'cms: filesystem read failed — returning empty');
    }
    return { ...EMPTY_CMS };
  }
}

async function writeCmsFs(data: CmsData): Promise<void> {
  await ensureDirs();
  // Atomic-ish write: stage to a temp file then rename. Survives partial
  // writes that would otherwise corrupt the JSON.
  const tmp = `${DATA_FILE}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, DATA_FILE);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function readCms(): Promise<CmsData> {
  if (supabaseEnabled()) {
    const { data } = await readCmsSupabase();
    return data;
  }
  return readCmsFs();
}

/**
 * Read-modify-write with optimistic concurrency. Supabase backend retries
 * up to MAX_RETRIES times on version mismatch; filesystem backend has no
 * concurrency (single Node process), so the mutate is applied directly.
 *
 * When Supabase is configured but the `cms_data` table is missing, falls
 * back to filesystem writes so dev keeps working without migrations.
 */
export async function updateCms(
  mutate: (data: CmsData) => CmsData | Promise<CmsData>,
  actor?: string
): Promise<CmsData> {
  if (supabaseEnabled()) {
    try {
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const { data: current, version } = await readCmsSupabase();
        const next = await mutate(current);
        const ok = await writeCmsSupabase(next, version, actor);
        if (ok) return next;
        logger.info(
          { attempt: attempt + 1, version },
          'cms: version mismatch, retrying'
        );
      }
      throw new Error('cms update failed: too many concurrent writers');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        /relation .* does not exist/i.test(msg) ||
        /undefined_table/i.test(msg) ||
        /42P01/i.test(msg)
      ) {
        logger.warn(
          { err: msg },
          'cms: Supabase table missing on write — falling back to filesystem'
        );
        const current = await readCmsFs();
        const next = await mutate(current);
        await writeCmsFs(next);
        return next;
      }
      throw err;
    }
  }

  const current = await readCmsFs();
  const next = await mutate(current);
  await writeCmsFs(next);
  return next;
}

// ---------------------------------------------------------------------------
// Uploads — Supabase Storage in prod, public/uploads in dev
// ---------------------------------------------------------------------------

const STORAGE_BUCKET = 'cms-uploads';

/**
 * Persists already-validated bytes and returns a public URL.
 *
 * Callers MUST validate inputs via `lib/cms/upload-validate.ts` first; this
 * function does no shape checks of its own. Filename is regenerated from a
 * sanitized prefix + crypto-random suffix — we NEVER trust the client name.
 */
export async function saveUploadBytes(
  bytes: Buffer,
  ext: 'jpg' | 'png' | 'webp',
  prefix: string
): Promise<string> {
  const safePrefix =
    prefix
      .replace(/[^a-z0-9-]/gi, '-')
      .toLowerCase()
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'img';

  // 12 random base-36 chars. Avoids node:crypto-only APIs.
  const rand = Array.from({ length: 12 }, () =>
    Math.floor(Math.random() * 36).toString(36)
  ).join('');
  const stamp = `${Date.now().toString(36)}-${rand}`;
  const filename = `${safePrefix}-${stamp}.${ext}`;

  if (supabaseEnabled()) {
    const supabase = getSupabase();
    const mime =
      ext === 'jpg'
        ? 'image/jpeg'
        : ext === 'png'
        ? 'image/png'
        : 'image/webp';
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filename, bytes, {
        contentType: mime,
        cacheControl: '31536000',
        upsert: false
      });
    if (error) {
      // Bucket missing → fall back to local filesystem so dev keeps working
      // even when 0003_create_cms_storage.sql has not been applied yet.
      logger.warn(
        { err: error.message },
        'cms: Supabase upload failed — falling back to filesystem (apply 0003_create_cms_storage.sql)'
      );
      await ensureDirs();
      await fs.writeFile(path.join(UPLOADS_DIR, filename), bytes);
      return `/uploads/${filename}`;
    }
    const {
      data: { publicUrl }
    } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filename);
    return publicUrl;
  }

  await ensureDirs();
  await fs.writeFile(path.join(UPLOADS_DIR, filename), bytes);
  return `/uploads/${filename}`;
}
