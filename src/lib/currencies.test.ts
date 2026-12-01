import { describe, expect, it, vi } from 'vitest';
import { currencyName, listCurrencies } from './currencies';

describe('listCurrencies', () => {
  it('offers the common currencies', () => {
    const currencies = listCurrencies();
    for (const code of ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NGN', 'INR', 'BRL']) {
      expect(currencies).toContain(code);
    }
    expect(currencies.length).toBeGreaterThan(100);
  });

  it('returns three-letter codes in alphabetical order, each once', () => {
    const currencies = listCurrencies();
    expect(currencies.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
    expect(currencies).toEqual([...currencies].sort());
    expect(new Set(currencies).size).toBe(currencies.length);
  });

  it('adds the codes it is asked to include, without repeating one it already has', () => {
    const currencies = listCurrencies(['XTS', 'USD']);
    expect(currencies).toContain('XTS');
    expect(currencies.filter((code) => code === 'USD')).toHaveLength(1);
    expect(currencies).toEqual([...currencies].sort());
  });

  it('falls back to a built-in list where the browser cannot list currencies', () => {
    vi.stubGlobal('Intl', { ...Intl, supportedValuesOf: undefined });

    const currencies = listCurrencies(['XTS']);

    expect(currencies).toContain('USD');
    expect(currencies).toContain('NGN');
    expect(currencies).toContain('XTS');
    expect(currencies.length).toBeLessThan(50);
    expect(currencies).toEqual([...currencies].sort());
  });
});

describe('currencyName', () => {
  it.each([
    ['USD', 'US Dollar'],
    ['EUR', 'Euro'],
    ['NGN', 'Nigerian Naira'],
    ['JPY', 'Japanese Yen'],
  ])('names %s "%s"', (code, name) => {
    expect(currencyName(code)).toBe(name);
  });

  it('falls back to the code for something that is not a currency code', () => {
    expect(currencyName('not a code')).toBe('not a code');
  });
});
