import 'server-only';
import { getSupabase } from '@/lib/supabase';

const BUCKET = 'cms-uploads';

export type MediaItem = {
  path: string;
  publicUrl: string;
  bytes: number;
  createdAt: string;
};

export async function listMedia(limit = 200, offset = 0): Promise<MediaItem[]> {
  const supabase = getSupabase();
  const bucket = supabase.storage.from(BUCKET);
  const { data, error } = await bucket.list('', {
    limit,
    offset,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error) {
    console.error('[media] listMedia failed:', error.message);
    return [];
  }
  return (data ?? []).map((o) => ({
    path: o.name,
    publicUrl: bucket.getPublicUrl(o.name).data.publicUrl,
    bytes: o.metadata?.size ?? 0,
    createdAt: o.created_at ?? new Date().toISOString(),
  }));
}

export async function deleteMedia(path: string): Promise<void> {
  if (path.includes('..') || path.startsWith('/') || path.includes('\\')) {
    throw new Error('invalid path');
  }
  const supabase = getSupabase();
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw new Error(error.message);
}
