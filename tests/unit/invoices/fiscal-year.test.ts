import { describe, test, expect } from 'vitest';
import { fiscalYearForDate, istIsoDate, toIstParts } from '@/lib/invoices/fiscal-year';

describe('fiscal-year', () => {
  test('Indian FY runs April 1 → March 31', () => {
    // 1 April 2026 IST → FY 2026-27
    expect(fiscalYearForDate(new Date('2026-03-31T18:30:00Z'))).toBe('2026-27');
    expect(fiscalYearForDate(new Date('2026-04-01T00:00:00+05:30'))).toBe('2026-27');
    // 31 March 2027 IST → still FY 2026-27
    expect(fiscalYearForDate(new Date('2027-03-31T18:00:00+05:30'))).toBe('2026-27');
    // 1 April 2027 IST → FY 2027-28
    expect(fiscalYearForDate(new Date('2027-04-01T00:00:00+05:30'))).toBe('2027-28');
  });

  test('UTC ↔ IST boundary at March 31 evening', () => {
    // 31 March 22:00 UTC = 1 April 03:30 IST. New FY.
    expect(fiscalYearForDate(new Date('2027-03-31T22:00:00Z'))).toBe('2027-28');
    // 1 April 00:00 UTC = 1 April 05:30 IST. Same FY.
    expect(fiscalYearForDate(new Date('2027-04-01T00:00:00Z'))).toBe('2027-28');
  });

  test('FY label always uses 2-digit end year', () => {
    expect(fiscalYearForDate(new Date('1999-05-01T00:00:00+05:30'))).toBe('1999-00');
    expect(fiscalYearForDate(new Date('2000-05-01T00:00:00+05:30'))).toBe('2000-01');
    expect(fiscalYearForDate(new Date('2099-05-01T00:00:00+05:30'))).toBe('2099-00');
  });

  test('istIsoDate formats YYYY-MM-DD in IST', () => {
    // 21 June 2026 12:00 UTC = 17:30 IST same day
    expect(istIsoDate(new Date('2026-06-21T12:00:00Z'))).toBe('2026-06-21');
    // 21 June 2026 19:00 UTC = 00:30 IST 22 June (next day)
    expect(istIsoDate(new Date('2026-06-21T19:00:00Z'))).toBe('2026-06-22');
  });

  test('toIstParts is 1-based month', () => {
    expect(toIstParts(new Date('2026-01-15T05:00:00Z')).month).toBe(1);
    expect(toIstParts(new Date('2026-12-15T05:00:00Z')).month).toBe(12);
  });
});
