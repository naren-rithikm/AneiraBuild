import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  getSupabase: vi.fn(),
}));
// `env` is a snapshot of process.env at module-import time in skipValidation
// mode (NODE_ENV=test). Alias it to live process.env so the per-test
// mutations below actually flow into env.* reads from production code.
vi.mock('@/lib/env', () => ({ env: process.env }));

import { mirrorOrderWebhook } from '@/lib/shopify/order-mirror';
import { getSupabase } from '@/lib/supabase';

function mockSupabaseInsert(error: { message: string } | null = null) {
  const insert = vi.fn().mockResolvedValue({ error });
  vi.mocked(getSupabase).mockReturnValue({
    from: () => ({ insert }),
  } as never);
  return insert;
}

describe('mirrorOrderWebhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
  });

  test('skips silently when SUPABASE_URL missing', async () => {
    delete process.env.SUPABASE_URL;
    const insert = mockSupabaseInsert();
    await mirrorOrderWebhook('orders/create', { id: 1 });
    expect(insert).not.toHaveBeenCalled();
  });

  test('skips silently when SUPABASE_SERVICE_ROLE_KEY missing', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const insert = mockSupabaseInsert();
    await mirrorOrderWebhook('orders/create', { id: 1 });
    expect(insert).not.toHaveBeenCalled();
  });

  test('skips silently when payload has no id', async () => {
    const insert = mockSupabaseInsert();
    await mirrorOrderWebhook('orders/create', {});
    expect(insert).not.toHaveBeenCalled();
  });

  test('extracts flat columns from valid payload', async () => {
    const insert = mockSupabaseInsert();
    await mirrorOrderWebhook('orders/create', {
      id: 12345,
      order_number: 1001,
      name: '#ANE1001',
      created_at: '2026-06-13T10:00:00Z',
      updated_at: '2026-06-13T10:05:00Z',
      processed_at: '2026-06-13T10:01:00Z',
      financial_status: 'paid',
      fulfillment_status: null,
      current_total_price: '129.50',
      currency: 'GBP',
      email: 'shopper@example.com',
      customer: { id: 'cust-9', email: 'cust@example.com' },
    });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        shopify_id: '12345',
        shopify_order_number: '1001',
        shopify_name: '#ANE1001',
        shopify_topic: 'orders/create',
        shopify_created_at: '2026-06-13T10:00:00.000Z',
        shopify_updated_at: '2026-06-13T10:05:00.000Z',
        shopify_processed_at: '2026-06-13T10:01:00.000Z',
        financial_status: 'paid',
        fulfillment_status: null,
        total_price_amount: 129.5,
        total_price_currency: 'GBP',
        customer_id: 'cust-9',
        customer_email: 'cust@example.com',
      })
    );
  });

  test('inserts with topic tag', async () => {
    const insert = mockSupabaseInsert();
    await mirrorOrderWebhook('orders/fulfilled', { id: 999 });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ shopify_topic: 'orders/fulfilled', shopify_id: '999' })
    );
  });

  test('swallows insert errors (does not throw)', async () => {
    mockSupabaseInsert({ message: 'permission denied' });
    await expect(
      mirrorOrderWebhook('orders/create', { id: 1 })
    ).resolves.toBeUndefined();
  });

  test('swallows unexpected getSupabase exception', async () => {
    vi.mocked(getSupabase).mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(
      mirrorOrderWebhook('orders/create', { id: 1 })
    ).resolves.toBeUndefined();
  });
});
