import { describe, expect, test } from 'vitest';
import { dedupeFragments } from '@/lib/shopify/client';

const MONEY = `fragment MoneyParts on MoneyV2 { amount currencyCode }`;
const IMAGE = `fragment ImageParts on Image { url altText }`;

describe('dedupeFragments', () => {
  test('removes a duplicated fragment definition, keeping the first', () => {
    const query = `
      query Q { product { ...MoneyParts } }
      ${MONEY}
      ${MONEY}
    `;
    const out = dedupeFragments(query);
    const count = (out.match(/fragment MoneyParts on MoneyV2/g) ?? []).length;
    expect(count).toBe(1);
  });

  test('keeps distinct fragments and the operation body intact', () => {
    const query = `query Q { product { ...MoneyParts ...ImageParts } } ${MONEY} ${IMAGE} ${MONEY} ${IMAGE}`;
    const out = dedupeFragments(query);
    expect((out.match(/fragment MoneyParts/g) ?? []).length).toBe(1);
    expect((out.match(/fragment ImageParts/g) ?? []).length).toBe(1);
    expect(out).toContain('query Q { product { ...MoneyParts ...ImageParts } }');
  });

  test('handles nested braces inside a fragment body', () => {
    const withNested = `fragment P on Product { variants(first: 10) { nodes { id price { amount } } } }`;
    const query = `query Q { ...P } ${withNested} ${withNested}`;
    const out = dedupeFragments(query);
    expect((out.match(/fragment P on Product/g) ?? []).length).toBe(1);
    // The single kept copy must still contain the full nested body.
    expect(out).toContain('nodes { id price { amount } }');
  });

  test('is a no-op when there are no duplicates', () => {
    const query = `query Q { product { ...MoneyParts } } ${MONEY}`;
    expect(dedupeFragments(query)).toBe(query);
  });
});
