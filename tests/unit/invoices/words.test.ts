import { describe, test, expect } from 'vitest';
import { amountInWords } from '@/lib/invoices/words';

describe('amountInWords (Indian)', () => {
  test('photo invoice grand total ₹1,48,442', () => {
    // 148442 rupees, 0 paise
    expect(amountInWords(14_844_200)).toBe(
      'One Lakh Forty Eight Thousand Four Hundred Forty Two Rupees Only'
    );
  });

  test('paise component', () => {
    expect(amountInWords(14_844_256)).toBe(
      'One Lakh Forty Eight Thousand Four Hundred Forty Two Rupees and Fifty Six Paise Only'
    );
  });

  test('zero', () => {
    expect(amountInWords(0)).toBe('Zero Rupees Only');
  });

  test('lakh boundary', () => {
    expect(amountInWords(100_000_00)).toBe('One Lakh Rupees Only');
    expect(amountInWords(99_999_00)).toBe(
      'Ninety Nine Thousand Nine Hundred Ninety Nine Rupees Only'
    );
  });

  test('crore boundary', () => {
    expect(amountInWords(1_00_00_000_00)).toBe('One Crore Rupees Only');
  });

  test('teens + hundreds', () => {
    expect(amountInWords(10_00)).toBe('Ten Rupees Only');
    expect(amountInWords(11_00)).toBe('Eleven Rupees Only');
    expect(amountInWords(19_00)).toBe('Nineteen Rupees Only');
    expect(amountInWords(20_00)).toBe('Twenty Rupees Only');
    expect(amountInWords(100_00)).toBe('One Hundred Rupees Only');
    expect(amountInWords(101_00)).toBe('One Hundred One Rupees Only');
  });

  test('rejects non-integer paise', () => {
    expect(() => amountInWords(1.5)).toThrow();
    expect(() => amountInWords(NaN)).toThrow();
  });
});
