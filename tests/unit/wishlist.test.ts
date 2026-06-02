/**
 * Schema-level tests for the Shopify-wishlist input validators. The action
 * wrappers themselves are exercised end-to-end once a real Supabase + Shopify
 * env is wired; here we cover the GID regex + array bounds, which are the
 * highest-risk validation surface (and the only fully-pure layer).
 */

import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { PRODUCT_VARIANT_GID_RE } from '@/lib/shopify/gid';

const variantId = z
  .string()
  .regex(PRODUCT_VARIANT_GID_RE, 'Invalid ProductVariant GID');
const mergeInput = z.object({ variantIds: z.array(variantId).max(200) });

describe('wishlist variantId validation', () => {
  test('accepts well-formed ProductVariant GID', () => {
    expect(() =>
      variantId.parse('gid://shopify/ProductVariant/41234567890')
    ).not.toThrow();
  });

  test('accepts underscores and hyphens in id segment', () => {
    expect(() =>
      variantId.parse('gid://shopify/ProductVariant/abc-123_456')
    ).not.toThrow();
  });

  test('rejects plain handle (no GID format)', () => {
    expect(() => variantId.parse('slim-rope-chain')).toThrow();
  });

  test('rejects malformed scheme', () => {
    expect(() =>
      variantId.parse('shopify://ProductVariant/123')
    ).toThrow();
  });

  test('rejects empty id segment', () => {
    expect(() =>
      variantId.parse('gid://shopify/ProductVariant/')
    ).toThrow();
  });

  test('rejects whitespace in id segment', () => {
    expect(() =>
      variantId.parse('gid://shopify/ProductVariant/abc 123')
    ).toThrow();
  });

  test('rejects non-ProductVariant resource type (semantic guard)', () => {
    expect(() => variantId.parse('gid://shopify/Product/123')).toThrow();
    expect(() => variantId.parse('gid://shopify/Collection/123')).toThrow();
    expect(() => variantId.parse('gid://shopify/Customer/123')).toThrow();
  });
});

describe('wishlist merge bounds', () => {
  test('accepts empty array', () => {
    expect(() => mergeInput.parse({ variantIds: [] })).not.toThrow();
  });

  test('accepts up to 200 ids', () => {
    const ids = Array.from(
      { length: 200 },
      (_, i) => `gid://shopify/ProductVariant/${i + 1}`
    );
    expect(() => mergeInput.parse({ variantIds: ids })).not.toThrow();
  });

  test('rejects more than 200 ids', () => {
    const ids = Array.from(
      { length: 201 },
      (_, i) => `gid://shopify/ProductVariant/${i + 1}`
    );
    expect(() => mergeInput.parse({ variantIds: ids })).toThrow();
  });

  test('rejects array with any malformed id', () => {
    expect(() =>
      mergeInput.parse({
        variantIds: ['gid://shopify/ProductVariant/1', 'bad-id'],
      })
    ).toThrow();
  });
});
