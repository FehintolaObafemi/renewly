import { expect, test as base, type Page } from '@playwright/test';

/**
 * The `test` to use in every spec that exercises a feature. On top of what the spec itself
 * checks, a test fails if the browser console shows an error, a request fails, or anything
 * is requested from another origin while it runs.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page, baseURL }, use) => {
      const appOrigin = new URL(baseURL ?? 'http://localhost').origin;
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`uncaught error: ${error.message}`));
      page.on('response', (response) => {
        if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
      });
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol.startsWith('http') && url.origin !== appOrigin) {
          problems.push(`request to another origin: ${request.url()}`);
        }
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** A date `days` from today as YYYY-MM-DD, on the same calendar the browser uses. */
export function dateInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const pageHeading = (page: Page) => page.getByRole('heading', { level: 1 });

/** True for the "mobile" project (375px wide), false for "desktop" (1280px wide). */
export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

/** How far the page can be scrolled sideways, in pixels. It should always be 0. */
export const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** What the add form needs to be told. Everything else keeps its default. */
export interface NewSubscription {
  name: string;
  amount: string;
  /** The next charge is this many days from today. */
  dueInDays: number;
  category?: string;
  /** The label of a billing cycle, such as "Yearly". Monthly when left out. */
  cycle?: string;
}

/** Adds a subscription through the form, from wherever the app is, and ends on the list. */
export async function addSubscription(page: Page, subscription: NewSubscription): Promise<void> {
  const { name, amount, dueInDays, category = 'Streaming', cycle } = subscription;
  await page.goto('./#/subscriptions/new');
  await expect(pageHeading(page)).toHaveText('Add subscription');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  if (cycle) await page.getByLabel('Billing cycle').selectOption(cycle);
  await page.getByLabel('Next charge date').fill(dateInDays(dueInDays));
  await page.getByLabel('Category').selectOption(category);
  await page.getByRole('button', { name: 'Add subscription' }).click();
  await expect(page.getByText(`${name} added`)).toBeVisible();
}
