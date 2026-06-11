import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn(),
}));
vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(),
}));
vi.mock('@/lib/cms/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/cms/auth')>('@/lib/cms/auth');
  return {
    ...actual,
    verifyAdminToken: vi.fn(),
    isDevAdminBypass: vi.fn(),
  };
});
// `env` is a snapshot of process.env at module-import time in skipValidation
// mode (NODE_ENV=test). Alias it to live process.env so the per-test
// mutations below actually flow into env.* reads from production code.
vi.mock('@/lib/env', () => ({ env: process.env }));

import { logAdminAction, listAudit } from '@/lib/cms/audit';
import { requireAdmin } from '@/lib/cms/rbac';
import { getSupabase } from '@/lib/supabase';
import { cookies, headers } from 'next/headers';
import { verifyAdminToken, isDevAdminBypass } from '@/lib/cms/auth';

function mockHeaders(map: Record<string, string | null> = {}) {
  vi.mocked(headers).mockResolvedValue({
    get: (k: string) => map[k] ?? null,
  } as never);
}

function mockCookies(token?: string) {
  vi.mocked(cookies).mockResolvedValue({
    get: (k: string) => (k === 'aneira_admin' ? { value: token } : undefined),
  } as never);
}

function mockSupabaseInsert(error: { message: string } | null = null) {
  const insert = vi.fn().mockResolvedValue({ error });
  vi.mocked(getSupabase).mockReturnValue({
    from: () => ({ insert }),
  } as never);
  return insert;
}

describe('logAdminAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('never throws when Supabase insert errors', async () => {
    mockHeaders();
    mockSupabaseInsert({ message: 'forbidden' });
    await expect(
      logAdminAction({ actor: 'admin', action: 'save_x', target: 'x' })
    ).resolves.toBeUndefined();
  });

  test('never throws when getSupabase throws', async () => {
    mockHeaders();
    vi.mocked(getSupabase).mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(
      logAdminAction({ actor: 'admin', action: 'save_x', target: 'x' })
    ).resolves.toBeUndefined();
  });

  test('no-op when SUPABASE_URL missing', async () => {
    delete process.env.SUPABASE_URL;
    const insert = mockSupabaseInsert();
    await logAdminAction({ actor: 'admin', action: 'save_x', target: 'x' });
    expect(insert).not.toHaveBeenCalled();
  });

  test('inserts payload with IP from x-forwarded-for', async () => {
    mockHeaders({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8', 'user-agent': 'curl' });
    const insert = mockSupabaseInsert();
    await logAdminAction({ actor: 'admin', action: 'save_x', target: 'x', diff: { a: 1 } });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      actor: 'admin',
      action: 'save_x',
      target: 'x',
      diff: { a: 1 },
      ip: '1.2.3.4',
      ua: 'curl',
    }));
  });
});

describe('listAudit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('returns [] on Supabase missing', async () => {
    delete process.env.SUPABASE_URL;
    expect(await listAudit()).toEqual([]);
  });

  test('returns [] on query error', async () => {
    const range = vi.fn().mockResolvedValue({ data: null, error: { message: 'oops' } });
    const order = vi.fn().mockReturnValue({ range });
    const select = vi.fn().mockReturnValue({ order });
    vi.mocked(getSupabase).mockReturnValue({
      from: () => ({ select }),
    } as never);
    expect(await listAudit()).toEqual([]);
  });
});

describe('requireAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_OWNERS = '';
    process.env.ADMIN_USERNAME = 'admin';
  });

  test('grants editor + owner in dev bypass', async () => {
    vi.mocked(isDevAdminBypass).mockReturnValue(true);
    await expect(requireAdmin('editor')).resolves.toBe('admin');
    await expect(requireAdmin('owner')).resolves.toBe('admin');
  });

  test('rejects when token missing in production', async () => {
    vi.mocked(isDevAdminBypass).mockReturnValue(false);
    mockCookies(undefined);
    vi.mocked(verifyAdminToken).mockResolvedValue(null as never);
    await expect(requireAdmin('editor')).rejects.toThrow('Not authorised');
  });

  test('rejects owner role when actor not in ADMIN_OWNERS', async () => {
    vi.mocked(isDevAdminBypass).mockReturnValue(false);
    mockCookies('valid-token');
    vi.mocked(verifyAdminToken).mockResolvedValue({ sub: 'admin' } as never);
    process.env.ADMIN_OWNERS = 'alice,bob';
    await expect(requireAdmin('owner')).rejects.toThrow('Owner role');
  });

  test('grants owner role when actor in ADMIN_OWNERS', async () => {
    vi.mocked(isDevAdminBypass).mockReturnValue(false);
    mockCookies('valid-token');
    vi.mocked(verifyAdminToken).mockResolvedValue({ sub: 'admin' } as never);
    process.env.ADMIN_OWNERS = 'admin,alice';
    await expect(requireAdmin('owner')).resolves.toBe('admin');
  });
});
