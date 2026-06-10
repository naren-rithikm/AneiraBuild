import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn(),
}));

import { listMedia, deleteMedia } from '@/lib/cms/media';
import { getSupabase } from '@/lib/supabase';

function mockBucket(opts: { listData?: any; listError?: any; removeError?: any }) {
  const from = vi.fn().mockReturnValue({
    list: vi.fn().mockResolvedValue({ data: opts.listData ?? null, error: opts.listError ?? null }),
    getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.example/IMG' } }),
    remove: vi.fn().mockResolvedValue({ error: opts.removeError ?? null }),
  });
  vi.mocked(getSupabase).mockReturnValue({ storage: { from } } as never);
  return from;
}

describe('listMedia', () => {
  beforeEach(() => vi.clearAllMocks());

  test('returns empty array on error', async () => {
    mockBucket({ listError: { message: 'oops' } });
    expect(await listMedia()).toEqual([]);
  });

  test('maps storage list to MediaItem', async () => {
    mockBucket({
      listData: [
        { name: 'a.jpg', metadata: { size: 1234 }, created_at: '2026-01-01T00:00:00Z' }
      ]
    });
    const items = await listMedia();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      path: 'a.jpg',
      publicUrl: 'https://cdn.example/IMG',
      bytes: 1234,
      createdAt: '2026-01-01T00:00:00Z',
    });
  });

  test('handles null data gracefully', async () => {
    mockBucket({ listData: null });
    expect(await listMedia()).toEqual([]);
  });

  test('defaults bytes to 0 when metadata.size missing', async () => {
    mockBucket({ listData: [{ name: 'x.png', metadata: {}, created_at: '2026-01-01T00:00:00Z' }] });
    const items = await listMedia();
    expect(items[0].bytes).toBe(0);
  });
});

describe('deleteMedia', () => {
  beforeEach(() => vi.clearAllMocks());

  test('resolves when remove succeeds', async () => {
    mockBucket({});
    await expect(deleteMedia('a.jpg')).resolves.toBeUndefined();
  });

  test('throws when remove errors', async () => {
    mockBucket({ removeError: { message: 'forbidden' } });
    await expect(deleteMedia('a.jpg')).rejects.toThrow('forbidden');
  });

  test('rejects path with traversal segment', async () => {
    mockBucket({});
    await expect(deleteMedia('../etc/passwd')).rejects.toThrow('invalid path');
  });

  test('rejects path starting with /', async () => {
    mockBucket({});
    await expect(deleteMedia('/abs.jpg')).rejects.toThrow('invalid path');
  });

  test('rejects path with backslash', async () => {
    mockBucket({});
    await expect(deleteMedia('a\\b.jpg')).rejects.toThrow('invalid path');
  });
});
