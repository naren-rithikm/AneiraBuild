import { describe, expect, test, vi } from 'vitest';
import { createHmac } from 'node:crypto';

vi.mock('@/lib/shopify/order-mirror', () => ({
  mirrorOrderWebhook: vi.fn().mockResolvedValue(undefined),
}));

import {
  processShopifyWebhook,
  type WebhookDeps,
} from '@/lib/shopify/webhook-process';
import { mirrorOrderWebhook } from '@/lib/shopify/order-mirror';

const SECRET = 'shpss_test_secret_for_webhook_unit_test';
const SHOP_DOMAIN = 'aneira-2.myshopify.com';

function hmac(body: string): string {
  return createHmac('sha256', SECRET).update(body, 'utf8').digest('base64');
}

function makeRequest({
  body,
  hmacHeader,
  topic,
  webhookId,
  shopDomain = SHOP_DOMAIN,
}: {
  body: string;
  hmacHeader?: string;
  topic?: string;
  webhookId?: string;
  shopDomain?: string | null;
}): Request {
  const headers = new Headers();
  if (hmacHeader !== undefined) headers.set('x-shopify-hmac-sha256', hmacHeader);
  if (topic !== undefined) headers.set('x-shopify-topic', topic);
  if (webhookId !== undefined) headers.set('x-shopify-webhook-id', webhookId);
  if (shopDomain !== null) headers.set('x-shopify-shop-domain', shopDomain);
  return new Request('https://aneira.com/api/webhooks/shopify', {
    method: 'POST',
    headers,
    body,
  });
}

function makeDeps(overrides: Partial<WebhookDeps> = {}): WebhookDeps {
  return {
    secret: SECRET,
    expectedShopDomain: SHOP_DOMAIN,
    markProcessed: vi.fn(async () => true),
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    ...overrides,
  };
}

describe('processShopifyWebhook — auth', () => {
  test('rejects request without HMAC header (401)', async () => {
    const body = JSON.stringify({ id: 1 });
    const req = makeRequest({ body, topic: 'products/update', webhookId: 'w1' });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(401);
  });

  test('rejects request with wrong HMAC (401)', async () => {
    const body = JSON.stringify({ id: 1 });
    const req = makeRequest({
      body,
      hmacHeader: hmac('different body'),
      topic: 'products/update',
      webhookId: 'w1',
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(401);
  });

  test('rejects request without topic header (400)', async () => {
    const body = JSON.stringify({ id: 1 });
    const req = makeRequest({ body, hmacHeader: hmac(body), webhookId: 'w1' });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(400);
  });

  test('rejects request whose shop-domain header differs from expected (401)', async () => {
    const body = JSON.stringify({ id: 1 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'w1',
      shopDomain: 'attacker-store.myshopify.com',
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(401);
  });

  test('rejects request without shop-domain header (401)', async () => {
    const body = JSON.stringify({ id: 1 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'w1',
      shopDomain: null,
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(401);
  });
});

describe('processShopifyWebhook — idempotency', () => {
  test('returns 200 without dispatching when markProcessed says already-seen', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'wh-already-seen',
    });
    const revalidatePath = vi.fn();
    const markProcessed = vi.fn(async () => false);
    const res = await processShopifyWebhook(req, makeDeps({ markProcessed, revalidatePath }));
    expect(res.status).toBe(200);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test('passes 200 + dispatches when markProcessed says first-seen', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'wh-fresh',
    });
    const revalidateTag = vi.fn();
    const markProcessed = vi.fn(async () => true);
    const res = await processShopifyWebhook(
      req,
      makeDeps({ markProcessed, revalidateTag })
    );
    expect(res.status).toBe(200);
    expect(markProcessed).toHaveBeenCalledWith('wh-fresh');
  });

  test('rejects request without webhook-id header (400) — replay protection requires a stable id', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
    });
    const markProcessed = vi.fn(async () => true);
    const revalidatePath = vi.fn();
    const res = await processShopifyWebhook(
      req,
      makeDeps({ markProcessed, revalidatePath })
    );
    expect(res.status).toBe(400);
    expect(markProcessed).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test('returns 503 + does NOT dispatch when markProcessed throws (Shopify retries)', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'wh-redis-down',
    });
    const markProcessed = vi.fn(async () => {
      throw new Error('upstash unreachable');
    });
    const revalidatePath = vi.fn();
    const revalidateTag = vi.fn();
    const res = await processShopifyWebhook(
      req,
      makeDeps({ markProcessed, revalidatePath, revalidateTag })
    );
    expect(res.status).toBe(503);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});

describe('processShopifyWebhook — dispatch', () => {
  test('products/update revalidates product handle tag + /shop', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/update',
      webhookId: 'a',
    });
    const revalidatePath = vi.fn();
    const revalidateTag = vi.fn();
    await processShopifyWebhook(req, makeDeps({ revalidatePath, revalidateTag }));
    expect(revalidateTag).toHaveBeenCalledWith('product-slim-rope-chain');
    expect(revalidatePath).toHaveBeenCalledWith('/shop');
  });

  test('products/delete revalidates product handle tag', async () => {
    const body = JSON.stringify({ id: 1, handle: 'slim-rope-chain' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'products/delete',
      webhookId: 'b',
    });
    const revalidateTag = vi.fn();
    await processShopifyWebhook(req, makeDeps({ revalidateTag }));
    expect(revalidateTag).toHaveBeenCalledWith('product-slim-rope-chain');
  });

  test('collections/update revalidates /shop AND /shop/<handle>', async () => {
    const body = JSON.stringify({ id: 9, handle: 'everyday-gold' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'collections/update',
      webhookId: 'c',
    });
    const revalidatePath = vi.fn();
    await processShopifyWebhook(req, makeDeps({ revalidatePath }));
    expect(revalidatePath).toHaveBeenCalledWith('/shop');
    expect(revalidatePath).toHaveBeenCalledWith('/shop/everyday-gold');
  });

  test('inventory_levels/update revalidates inventory tag only', async () => {
    const body = JSON.stringify({ inventory_item_id: 1 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'inventory_levels/update',
      webhookId: 'd',
    });
    const revalidateTag = vi.fn();
    const revalidatePath = vi.fn();
    await processShopifyWebhook(req, makeDeps({ revalidateTag, revalidatePath }));
    expect(revalidateTag).toHaveBeenCalledWith('inventory');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test('metaobjects/update revalidates the whole catalog (rate change)', async () => {
    const body = JSON.stringify({ id: 7, type: 'metal_rates' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'metaobjects/update',
      webhookId: 'mo',
    });
    const revalidatePath = vi.fn();
    await processShopifyWebhook(req, makeDeps({ revalidatePath }));
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  test('unknown topic returns 200 (no-op) without throwing', async () => {
    const body = JSON.stringify({});
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'shop/update',
      webhookId: 'e',
    });
    const revalidateTag = vi.fn();
    const revalidatePath = vi.fn();
    const res = await processShopifyWebhook(req, makeDeps({ revalidateTag, revalidatePath }));
    expect(res.status).toBe(200);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test('app/uninstalled returns 200 and logs (no revalidation)', async () => {
    const body = JSON.stringify({ shop: 'aneira.myshopify.com' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'app/uninstalled',
      webhookId: 'f',
    });
    const revalidateTag = vi.fn();
    const revalidatePath = vi.fn();
    const res = await processShopifyWebhook(req, makeDeps({ revalidateTag, revalidatePath }));
    expect(res.status).toBe(200);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('processShopifyWebhook — order topics', () => {
  test('orders/create dispatches without error and triggers mirror', async () => {
    vi.mocked(mirrorOrderWebhook).mockClear();
    const body = JSON.stringify({ id: 4242 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/create',
      webhookId: 'o-create',
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(200);
    expect(mirrorOrderWebhook).toHaveBeenCalledWith(
      'orders/create',
      expect.objectContaining({ id: 4242 })
    );
  });

  test('orders/updated topic is recognised and mirrors', async () => {
    vi.mocked(mirrorOrderWebhook).mockClear();
    const body = JSON.stringify({ id: 4243 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/updated',
      webhookId: 'o-updated',
    });
    const revalidateTag = vi.fn();
    const revalidatePath = vi.fn();
    const res = await processShopifyWebhook(
      req,
      makeDeps({ revalidateTag, revalidatePath })
    );
    expect(res.status).toBe(200);
    expect(mirrorOrderWebhook).toHaveBeenCalledWith(
      'orders/updated',
      expect.objectContaining({ id: 4243 })
    );
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test('orders/fulfilled triggers revalidateTag("customer-orders") + mirror', async () => {
    vi.mocked(mirrorOrderWebhook).mockClear();
    const body = JSON.stringify({ id: 4244 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/fulfilled',
      webhookId: 'o-fulfilled',
    });
    const revalidateTag = vi.fn();
    const res = await processShopifyWebhook(req, makeDeps({ revalidateTag }));
    expect(res.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith('customer-orders');
    expect(mirrorOrderWebhook).toHaveBeenCalledWith(
      'orders/fulfilled',
      expect.objectContaining({ id: 4244 })
    );
  });

  test('orders/cancelled triggers revalidateTag("customer-orders") + mirror', async () => {
    vi.mocked(mirrorOrderWebhook).mockClear();
    const body = JSON.stringify({ id: 4245 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/cancelled',
      webhookId: 'o-cancelled',
    });
    const revalidateTag = vi.fn();
    const res = await processShopifyWebhook(req, makeDeps({ revalidateTag }));
    expect(res.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith('customer-orders');
    expect(mirrorOrderWebhook).toHaveBeenCalledWith(
      'orders/cancelled',
      expect.objectContaining({ id: 4245 })
    );
  });

  test('mirror rejection does NOT cause webhook to error (fire-and-forget)', async () => {
    vi.mocked(mirrorOrderWebhook).mockRejectedValueOnce(new Error('supabase down'));
    const body = JSON.stringify({ id: 4246 });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/create',
      webhookId: 'o-mirror-fail',
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(200);
  });
});

describe('processShopifyWebhook — orders/paid invoice dispatch', () => {
  test('returns 200 after invoice pipeline awaits (no fire-and-forget)', async () => {
    // The orchestrator catches its own exceptions, so a missing
    // Supabase env in the test runtime turns the inner work into a
    // logged error — the response still resolves cleanly to 200.
    const body = JSON.stringify({ id: 7777, name: '#7777', email: 'r@x.co' });
    const req = makeRequest({
      body,
      hmacHeader: hmac(body),
      topic: 'orders/paid',
      webhookId: 'o-paid-1',
    });
    const res = await processShopifyWebhook(req, makeDeps());
    expect(res.status).toBe(200);
  });
});
