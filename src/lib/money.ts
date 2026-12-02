/**
 * Money helpers. Amounts are whole "cents": hundredths of the currency's main unit, for
 * every currency (see `amountCentsSchema`).
 */

/** Up to nine digits, then optionally a dot or comma and one or two more digits. */
const AMOUNT_PATTERN = /^(\d{1,9})(?:[.,](\d{1,2}))?$/;

/**
 * Turns what someone typed into an amount box into cents: "9.99", "9,99", "9.9" and "10"
 * all work. Returns null for anything else, including negative numbers, more than two
 * decimals and thousands separators, which would be ambiguous ("1,234" or "1.234").
 */
export function parseAmount(input: string): number | null {
  const match = AMOUNT_PATTERN.exec(input.trim());
  if (!match) return null;
  const [, whole = '0', fraction = ''] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** The text to put back into an amount box: 999 becomes "9.99". */
export function formatAmountInput(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(currency: string, locale: string | undefined): Intl.NumberFormat {
  const key = `${locale ?? ''}|${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter;
}

/**
 * Formats cents for display in the reader's own number format: "$17.99", "€9.50",
 * "¥1,500". Pass `locale` to fix the format (tests do); leave it out to follow the device.
 */
export function formatMoney(amountCents: number, currency: string, locale?: string): string {
  return formatterFor(currency, locale).format(amountCents / 100);
}

/**
 * Formats cents in as few characters as will do, for the scale of a chart: "$0", "$250",
 * "$2.5", "$1.25K". From a thousand up it keeps two decimals at most, which is too coarse
 * for a price: use `formatMoney` wherever the exact amount matters.
 */
export function formatMoneyCompact(amountCents: number, currency: string, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}
