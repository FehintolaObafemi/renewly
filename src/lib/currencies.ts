/** Offered where the browser cannot list currencies itself (before 2022 or so). */
const FALLBACK_CURRENCIES = [
  'AUD',
  'BRL',
  'CAD',
  'CHF',
  'CNY',
  'DKK',
  'EUR',
  'GBP',
  'GHS',
  'HKD',
  'INR',
  'JPY',
  'KES',
  'MXN',
  'NGN',
  'NOK',
  'NZD',
  'PLN',
  'SEK',
  'SGD',
  'USD',
  'ZAR',
];

/**
 * Every ISO 4217 currency code the browser knows, in alphabetical order. `include` adds
 * codes that must be offered even if the browser does not list them, such as the currency
 * a subscription already uses.
 */
export function listCurrencies(include: readonly string[] = []): string[] {
  const known =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('currency')
      : FALLBACK_CURRENCIES;
  return [...new Set([...known, ...include])].sort();
}

/** The English name of a currency ("US Dollar"), or the code itself when it has none. */
export function currencyName(code: string, locale = 'en'): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}
