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

function hmac(body: string): string {
  return createHmac('sha256', SECRET).update(body, 'utf8').digest('base64');
}

function makeRequest({
  body,
  hmacHeader,
  topic,
  webhookId,
}: {
  body: string;
  hmacHeader?: string;
  topic?: string;
  webhookId?: string;
}): Request {
  const headers = new Headers();
  if (hmacHeader !== undefined) headers.set('x-shopify-hmac-sha256', hmacHeader);
  if (topic !== undefined) headers.set('x-shopify-topic', topic);
  if (webhookId !== undefined) headers.set('x-shopify-webhook-id', webhookId);
  return new Request('https://aneira.com/api/webhooks/shopify', {
    method: 'POST',
    headers,
    body,
  });
}

function makeDeps(overrides: Partial<WebhookDeps> = {}): WebhookDeps {
  return {
    secret: SECRET,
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

  test('passes through when webhook-id header absent (no dedupe but still dispatches)', async () => {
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
    expect(res.status).toBe(200);
    expect(markProcessed).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalled();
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
