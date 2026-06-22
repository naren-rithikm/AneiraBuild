import { describe, test, expect, beforeEach, afterEach } from 'vitest';

// Stub the env module BEFORE importing the unit under test so
// vi.resetModules() picks up our values on each case.
import { vi } from 'vitest';

describe('buildFromHeader', () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    process.env = { ...original };
  });

  test('returns null when EMAIL_FROM unset', async () => {
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_FROM_NAME;
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBeNull();
  });

  test('bare mailbox when EMAIL_FROM_NAME unset', async () => {
    process.env.EMAIL_FROM = 'rahul@aneira.co';
    delete process.env.EMAIL_FROM_NAME;
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBe('rahul@aneira.co');
  });

  test('display-name form when both set', async () => {
    process.env.EMAIL_FROM = 'rahul@aneira.co';
    process.env.EMAIL_FROM_NAME = 'Aneira';
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBe('Aneira <rahul@aneira.co>');
  });

  test('quotes display names with special chars', async () => {
    process.env.EMAIL_FROM = 'hi@aneira.co';
    process.env.EMAIL_FROM_NAME = 'Aneira, Atelier';
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBe('"Aneira, Atelier" <hi@aneira.co>');
  });

  test('escapes embedded quotes', async () => {
    process.env.EMAIL_FROM = 'hi@aneira.co';
    process.env.EMAIL_FROM_NAME = 'Aneira "the" atelier';
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBe('"Aneira \\"the\\" atelier" <hi@aneira.co>');
  });

  test('trims whitespace on both fields', async () => {
    process.env.EMAIL_FROM = '  rahul@aneira.co  ';
    process.env.EMAIL_FROM_NAME = '  Aneira  ';
    const { buildFromHeader } = await import('@/lib/email/from');
    expect(buildFromHeader()).toBe('Aneira <rahul@aneira.co>');
  });
});
