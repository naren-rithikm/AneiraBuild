import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Pricing action gates. The four exported actions in actions/pricing.ts
 * carry the highest blast radius on the site — a successful execute
 * rewrites every product price in Shopify. These tests pin:
 *
 *   - readMetalRatesForAdmin requires 'editor'+ (admin cookie or dev bypass)
 *   - saveMetalRatesAction requires 'owner' (typo in rates = wrong charges)
 *   - previewRecomputeAction requires 'owner'
 *   - executeRecomputeAction requires 'owner'
 *   - All three write actions short-circuit with a config error when
 *     the Shopify Admin token isn't set, instead of throwing or
 *     accidentally hitting `stub.myshopify.com`.
 *
 * We mock requireAdmin / writeMetalRates / build+execute so the tests
 * don't need a real database. The shape of the gate is what we care
 * about — failure to enforce owner is the actual launch risk.
 */

const requireAdmin = vi.fn();
const writeMetalRates = vi.fn();
const readMetalRates = vi.fn();
const readMetalRatesWithMeta = vi.fn();
const buildRecomputePlan = vi.fn();
const executeRecompute = vi.fn();
const isAdminApiConfigured = vi.fn();
const logAdminAction = vi.fn();
const getClientIp = vi.fn(async () => '127.0.0.1');
const updateCms = vi.fn();
const checkLimiter = vi.fn(async () => ({ allowed: true, remaining: 99, retryAfterMs: 0 }));

vi.mock('@/lib/cms/rbac', () => ({
  requireAdmin: (role?: string) => requireAdmin(role),
}));
vi.mock('@/lib/cms/audit', () => ({
  logAdminAction: (...args: unknown[]) => logAdminAction(...args),
}));
vi.mock('@/lib/cms/store', () => ({
  updateCms: (...args: unknown[]) => updateCms(...args),
  readCms: async () => ({ metalPrices: null }),
}));
vi.mock('@/lib/client-ip', () => ({
  getClientIp: () => getClientIp(),
}));
vi.mock('@/lib/rate-limit', () => ({
  rateLimiter: () => ({ check: checkLimiter, reset: vi.fn() }),
}));
vi.mock('@/lib/pricing/metal-prices', () => ({
  readMetalRates: () => readMetalRates(),
  readMetalRatesWithMeta: () => readMetalRatesWithMeta(),
  writeMetalRates: (...args: unknown[]) => writeMetalRates(...args),
}));
vi.mock('@/lib/pricing/recompute', () => ({
  buildRecomputePlan: () => buildRecomputePlan(),
  executeRecompute: (...args: unknown[]) => executeRecompute(...args),
}));
vi.mock('@/lib/shopify/admin', () => ({
  isAdminApiConfigured: () => isAdminApiConfigured(),
  ShopifyAdminConfigError: class ShopifyAdminConfigError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'ShopifyAdminConfigError';
    }
  },
}));
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  requireAdmin.mockResolvedValue('admin');
  isAdminApiConfigured.mockReturnValue(true);
  readMetalRates.mockResolvedValue({
    gold_22k: 7200,
    gold_18k: 5900,
    gold_14k: 4600,
    silver_925: 95,
    rose_gold: 6000,
    platinum: 3500,
    lab_diamond_per_carat: 25000,
  });
  readMetalRatesWithMeta.mockResolvedValue([]);
  writeMetalRates.mockResolvedValue({ ok: true });
  buildRecomputePlan.mockResolvedValue({
    rates: {},
    rows: [],
    totals: { total: 0, toUpdate: 0, skippedUnchanged: 0, skippedMissing: 0, skippedRate: 0 },
  });
  executeRecompute.mockResolvedValue({
    runId: 1,
    status: 'completed',
    productsTotal: 0,
    productsUpdated: 0,
    productsSkipped: 0,
    productsFailed: 0,
    errors: [],
    unchangedThresholdInr: 1,
  });
});

afterEach(() => {
  vi.resetModules();
});

const sampleRates = {
  gold_22k: 7200,
  gold_18k: 5900,
  gold_14k: 4600,
  silver_925: 95,
  rose_gold: 6000,
  platinum: 3500,
  lab_diamond_per_carat: 25000,
  show: false,
};

describe('readMetalRatesForAdmin', () => {
  test('calls requireAdmin with "editor" role', async () => {
    const { readMetalRatesForAdmin } = await import('@/actions/pricing');
    await readMetalRatesForAdmin();
    expect(requireAdmin).toHaveBeenCalledWith('editor');
  });

  test('returns rates + rows from store readers', async () => {
    const { readMetalRatesForAdmin } = await import('@/actions/pricing');
    const v = await readMetalRatesForAdmin();
    expect(v.rates.gold_22k).toBe(7200);
    expect(v.rows).toEqual([]);
  });
});

describe('saveMetalRatesAction — gate + validation', () => {
  test('requires OWNER role (not editor)', async () => {
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    await saveMetalRatesAction(sampleRates);
    expect(requireAdmin).toHaveBeenCalledWith('owner');
  });

  test('propagates owner check failure', async () => {
    requireAdmin.mockRejectedValueOnce(new Error('Owner role required.'));
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    await expect(saveMetalRatesAction(sampleRates)).rejects.toThrow('Owner role required.');
  });

  test('rejects negative gold rate', async () => {
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    const r = await saveMetalRatesAction({ ...sampleRates, gold_22k: -1 });
    expect(r.ok).toBe(false);
  });

  test('rejects absurdly high rate (max guard)', async () => {
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    const r = await saveMetalRatesAction({ ...sampleRates, gold_22k: 9_999_999 });
    expect(r.ok).toBe(false);
  });

  test('happy path writes + audits + returns ok', async () => {
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    const r = await saveMetalRatesAction(sampleRates);
    expect(r.ok).toBe(true);
    expect(writeMetalRates).toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'save_metal_rates' })
    );
  });

  test('returns { ok:false } when underlying writer fails', async () => {
    writeMetalRates.mockResolvedValueOnce({ ok: false, error: 'supabase down' });
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    const r = await saveMetalRatesAction(sampleRates);
    expect(r.ok).toBe(false);
  });

  test('rate-limited callers get a thrown error', async () => {
    checkLimiter.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterMs: 5_000 });
    const { saveMetalRatesAction } = await import('@/actions/pricing');
    await expect(saveMetalRatesAction(sampleRates)).rejects.toThrow(/slow down/);
  });
});

describe('previewRecomputeAction — gate + config check', () => {
  test('requires OWNER role', async () => {
    const { previewRecomputeAction } = await import('@/actions/pricing');
    await previewRecomputeAction();
    expect(requireAdmin).toHaveBeenCalledWith('owner');
  });

  test('returns { ok:false } when Admin API not configured', async () => {
    isAdminApiConfigured.mockReturnValueOnce(false);
    const { previewRecomputeAction } = await import('@/actions/pricing');
    const r = await previewRecomputeAction();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/SHOPIFY_ADMIN_API_TOKEN/i);
    expect(buildRecomputePlan).not.toHaveBeenCalled();
  });

  test('returns { ok:true, plan } on success', async () => {
    const { previewRecomputeAction } = await import('@/actions/pricing');
    const r = await previewRecomputeAction();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.totals.total).toBe(0);
  });
});

describe('executeRecomputeAction — gate + config + result', () => {
  test('requires OWNER role', async () => {
    const { executeRecomputeAction } = await import('@/actions/pricing');
    await executeRecomputeAction();
    expect(requireAdmin).toHaveBeenCalledWith('owner');
  });

  test('returns { ok:false } when Admin API not configured (does NOT execute)', async () => {
    isAdminApiConfigured.mockReturnValueOnce(false);
    const { executeRecomputeAction } = await import('@/actions/pricing');
    const r = await executeRecomputeAction();
    expect(r.ok).toBe(false);
    expect(executeRecompute).not.toHaveBeenCalled();
  });

  test('logs admin action with result snapshot', async () => {
    executeRecompute.mockResolvedValueOnce({
      runId: 42,
      status: 'completed',
      productsTotal: 100,
      productsUpdated: 87,
      productsSkipped: 13,
      productsFailed: 0,
      errors: [],
      unchangedThresholdInr: 1,
    });
    const { executeRecomputeAction } = await import('@/actions/pricing');
    await executeRecomputeAction();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'execute_recompute',
        diff: expect.objectContaining({ updated: 87, runId: 42 }),
      })
    );
  });

  test('rate-limit blocks rapid repeat invocations', async () => {
    checkLimiter.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterMs: 60_000 });
    const { executeRecomputeAction } = await import('@/actions/pricing');
    await expect(executeRecomputeAction()).rejects.toThrow(/slow down/);
  });
});
