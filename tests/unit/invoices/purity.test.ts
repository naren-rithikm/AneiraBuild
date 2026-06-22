import { describe, test, expect } from 'vitest';
import { purityFromMetalKey } from '@/lib/invoices/purity';

describe('purityFromMetalKey', () => {
  test('gold karats map to BIS IS 1417 stamps', () => {
    expect(purityFromMetalKey('gold_24')).toBe('999');
    expect(purityFromMetalKey('gold_22')).toBe('916');
    expect(purityFromMetalKey('gold_18')).toBe('750');
    expect(purityFromMetalKey('gold_14')).toBe('585');
  });

  test('silver → 925, platinum → 950', () => {
    expect(purityFromMetalKey('silver')).toBe('925');
    expect(purityFromMetalKey('silver_925')).toBe('925');
    expect(purityFromMetalKey('platinum')).toBe('950');
  });

  test('lab diamond → IGI marker', () => {
    expect(purityFromMetalKey('lab_diamond')).toBe('IGI');
    expect(purityFromMetalKey('lab_diamond_rate')).toBe('IGI');
  });

  test('case-insensitive + hyphen variants', () => {
    expect(purityFromMetalKey('GOLD_22')).toBe('916');
    expect(purityFromMetalKey('gold-22')).toBe('916');
    expect(purityFromMetalKey('Gold22')).toBe('916');
  });

  test('empty / null → empty string', () => {
    expect(purityFromMetalKey('')).toBe('');
    expect(purityFromMetalKey(null)).toBe('');
    expect(purityFromMetalKey(undefined)).toBe('');
  });

  test('unknown metal falls back to the trimmed key', () => {
    expect(purityFromMetalKey('rose_18')).toBe('rose_18');
    expect(purityFromMetalKey('  custom  ')).toBe('custom');
  });
});
