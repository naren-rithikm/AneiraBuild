import 'server-only';
import { getSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import type { CmsData } from './types';

export type HistoryRow = {
  id: number;
  version: number;
  data: CmsData;
  created_at: string;
  created_by: string | null;
};

export type ListHistoryOpts = {
  limit?: number;
  offset?: number;
};

export async function listHistory(opts: ListHistoryOpts = {}): Promise<HistoryRow[]> {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return [];
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('cms_history')
      .select('id, version, data, created_at, created_by')
      .order('version', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) {
      logger.warn({ err: error.message }, 'history: listHistory failed');
      return [];
    }
    return (data ?? []) as HistoryRow[];
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) },
      'history: listHistory unexpected failure');
    return [];
  }
}

export async function getHistoryVersion(version: number): Promise<HistoryRow | null> {
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('cms_history')
      .select('id, version, data, created_at, created_by')
      .eq('version', version)
      .single();
    if (error) {
      logger.warn({ err: error.message, version }, 'history: getHistoryVersion failed');
      return null;
    }
    return data as HistoryRow;
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) },
      'history: getHistoryVersion unexpected failure');
    return null;
  }
}
