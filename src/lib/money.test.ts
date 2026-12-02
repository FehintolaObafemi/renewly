import { describe, expect, it } from 'vitest';
import { formatAmountInput, formatMoney, formatMoneyCompact, parseAmount } from './money';
import { MAX_AMOUNT_CENTS } from './schemas';

describe('parseAmount', () => {
  it.each([
    ['9.99', 999],
    ['9,99', 999],
    ['9.9', 990],
    ['9', 900],
    ['10', 1000],
    ['0', 0],
    ['0.00', 0],
    ['0.05', 5],
    ['0,5', 50],
    ['17.99', 1799],
    ['129.99', 12999],
    ['1500', 150000],
    ['0010.50', 1050],
    ['  12.34  ', 1234],
    ['999999999.99', 99_999_999_999],
  ])('reads "%s" as %i cents', (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each([
    ['nothing at all', ''],
    ['only spaces', '   '],
    ['words', 'ten'],
    ['a currency symbol', '$9.99'],
    ['a currency code', '9.99 USD'],
    ['a negative number', '-5'],
    ['a plus sign', '+5'],
    ['three decimals', '9.999'],
    ['a trailing separator', '9.'],
    ['a leading separator', '.99'],
    ['a thousands separator', '1,234.56'],
    ['a thousands separator the other way round', '1.234,56'],
    ['a space inside', '9 .99'],
    ['scientific notation', '1e3'],
    ['hexadecimal', '0x10'],
    ['ten digits', '1000000000'],
    ['two separators', '9..99'],
  ])('rejects %s ("%s")', (_label, input) => {
    expect(parseAmount(input)).toBeNull();
  });

  it('never loses a cent to floating point', () => {
    // 0.29 * 100 is 28.999999999999996 in floating point, and 1.15 * 100 is 114.99999999999999.
    expect(parseAmount('0.29')).toBe(29);
    expect(parseAmount('1.15')).toBe(115);
    expect(parseAmount('19.99')).toBe(1999);
    for (let cents = 0; cents < 5000; cents += 1) {
      expect(parseAmount(formatAmountInput(cents))).toBe(cents);
    }
  });

  it('never returns more than the largest amount the schema accepts', () => {
    expect(parseAmount('999999999.99')).toBe(MAX_AMOUNT_CENTS);
  });
});

describe('formatAmountInput', () => {
  it.each([
    [999, '9.99'],
    [990, '9.90'],
    [1000, '10.00'],
    [5, '0.05'],
    [0, '0.00'],
    [150000, '1500.00'],
    [99_999_999_999, '999999999.99'],
  ])('writes %i cents as "%s"', (cents, text) => {
    expect(formatAmountInput(cents)).toBe(text);
  });
});

describe('formatMoney', () => {
  it.each([
    [1799, 'USD', '$17.99'],
    [1000, 'USD', '$10.00'],
    [0, 'USD', '$0.00'],
    [123456789, 'USD', '$1,234,567.89'],
    [950, 'EUR', '€9.50'],
    [1099, 'GBP', '£10.99'],
    [150000, 'JPY', '¥1,500'],
  ])('shows %i cents of %s as %s in US English', (cents, currency, text) => {
    expect(formatMoney(cents, currency, 'en-US')).toBe(text);
  });

  it('follows the locale it is given', () => {
    expect(formatMoney(123456, 'EUR', 'de-DE')).toBe('1.234,56\u00a0€');
    expect(formatMoney(123456, 'USD', 'en-GB')).toBe('US$1,234.56');
  });

  it('copes with a currency it has no symbol for', () => {
    expect(formatMoney(4500, 'XTS', 'en-US')).toContain('45.00');
  });

  it('follows the device when no locale is given', () => {
    expect(formatMoney(1799, 'USD')).toBe(
      new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(17.99),
    );
  });
});

describe('formatMoneyCompact', () => {
  it.each([
    [0, '$0'],
    [25, '$0.25'],
    [250, '$2.5'],
    [5000, '$50'],
    [25000, '$250'],
    [100000, '$1K'],
    [125000, '$1.25K'],
    [150000, '$1.5K'],
    [2500000, '$25K'],
    [250000000, '$2.5M'],
    [10_000_000_000_000, '$100B'],
  ])('shortens %i cents to %s', (cents, text) => {
    expect(formatMoneyCompact(cents, 'USD', 'en-US')).toBe(text);
  });

  it('drops the zeros a price would keep, and anything past two decimals', () => {
    expect(formatMoneyCompact(1000, 'USD', 'en-US')).toBe('$10');
    expect(formatMoneyCompact(1050, 'USD', 'en-US')).toBe('$10.5');
    expect(formatMoneyCompact(123456789, 'USD', 'en-US')).toBe('$1.23M');
  });

  it('uses the symbol of the currency it is given', () => {
    expect(formatMoneyCompact(5000, 'EUR', 'en-US')).toBe('€50');
    expect(formatMoneyCompact(150000, 'JPY', 'en-US')).toBe('¥1.5K');
  });

  it('follows the locale it is given', () => {
    expect(formatMoneyCompact(5000, 'EUR', 'de-DE')).toBe('50\u00a0€');
  });

  it('follows the device when no locale is given', () => {
    expect(formatMoneyCompact(150000, 'USD')).toBe(
      new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: 'USD',
        notation: 'compact',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(1500),
    );
  });
});
