import type { Locator, Page } from '@playwright/test';
import { dateInDays, expect, isMobile, pageHeading, sidewaysOverflow, test } from './support';

/** The value under one of the headline labels, such as "Monthly total". */
const figure = (page: Page, label: string): Locator =>
  page
    .locator('dt')
    .filter({ hasText: new RegExp(`^${label}$`) })
    .locator('xpath=following-sibling::dd[1]');

const section = (page: Page, name: string): Locator => page.getByRole('region', { name });
const charges = (page: Page): Locator =>
  page.getByRole('list', { name: 'Charges in the next 30 days' }).getByRole('listitem');
const slices = (page: Page): Locator => page.locator('.recharts-pie-sector path');
const bars = (page: Page): Locator => page.locator('.recharts-bar-rectangle path');

/** "$1,234.56" as 123456 cents. */
function cents(text: string | null): number {
  const digits = (text ?? '').replace(/[^0-9.]/g, '');
  if (digits === '') throw new Error(`"${text}" is not an amount of money`);
  return Math.round(Number(digits) * 100);
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

async function goToDashboard(page: Page) {
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(pageHeading(page)).toHaveText('Dashboard');
}

async function addSubscription(
  page: Page,
  subscription: {
    name: string;
    amount: string;
    category: string;
    cycle?: string;
    dueInDays: number;
  },
) {
  await expect(pageHeading(page)).toHaveText('Add subscription');
  await page.getByLabel('Name', { exact: true }).fill(subscription.name);
  await page.getByLabel('Amount', { exact: true }).fill(subscription.amount);
  if (subscription.cycle) await page.getByLabel('Billing cycle').selectOption(subscription.cycle);
  await page.getByLabel('Next charge date').fill(dateInDays(subscription.dueInDays));
  await page.getByLabel('Category').selectOption(subscription.category);
  await page.getByRole('button', { name: 'Add subscription' }).click();
  await expect(page.getByText(`${subscription.name} added`)).toBeVisible();
}

async function openDemoDashboard(page: Page) {
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(pageHeading(page)).toHaveText('Subscriptions');
  await goToDashboard(page);
  await expect(figure(page, 'Monthly total')).toBeVisible();
}

test('starts empty, then adds up each subscription as it is added', async ({ page }) => {
  await page.goto('./');
  const empty = section(page, 'No subscriptions yet');
  await expect(empty).toBeVisible();
  await expect(page.getByText('Monthly total')).toHaveCount(0);

  await empty.getByRole('link', { name: 'Add your first subscription' }).click();
  await addSubscription(page, {
    name: 'Netflix',
    amount: '17.99',
    category: 'Streaming',
    dueInDays: 10,
  });
  await goToDashboard(page);

  await expect(figure(page, 'Monthly total')).toHaveText('$17.99');
  await expect(figure(page, 'Yearly total')).toHaveText('$215.88');
  await expect(figure(page, 'Active subscriptions')).toHaveText('1');
  await expect(charges(page)).toHaveCount(1);
  await expect(charges(page).first()).toContainText('Netflix');
  await expect(charges(page).first()).toContainText('in 10 days');
  await expect(charges(page).first()).toContainText('$17.99');
  await expect(section(page, 'Next 30 days')).toContainText('Total$17.99');

  // A yearly plan due in two months: in the totals, not in the next 30 days.
  await page.getByRole('link', { name: 'Add subscription', exact: true }).click();
  await addSubscription(page, {
    name: 'Microsoft 365',
    amount: '120',
    category: 'Software',
    cycle: 'Yearly',
    dueInDays: 60,
  });
  await goToDashboard(page);

  await expect(figure(page, 'Monthly total')).toHaveText('$27.99');
  await expect(figure(page, 'Yearly total')).toHaveText('$335.88');
  await expect(figure(page, 'Active subscriptions')).toHaveText('2');
  await expect(charges(page)).toHaveCount(1);
  await expect(section(page, 'Next 30 days')).toContainText('Total$17.99');
  const legend = section(page, 'Spending by category').getByRole('listitem');
  await expect(legend).toHaveText([/Streaming\$17\.9964%/, /Software\$10\.0036%/]);

  // And it is all still there after a reload.
  await page.reload();
  await expect(figure(page, 'Monthly total')).toHaveText('$27.99');
  await expect(slices(page)).toHaveCount(2);
});

test('shows the demo data: totals, coming charges, categories and the year ahead', async ({
  page,
}) => {
  await openDemoDashboard(page);

  await expect(figure(page, 'Monthly total')).toHaveText('$239.29');
  await expect(figure(page, 'Yearly total')).toHaveText('$2,871.55');
  await expect(figure(page, 'Active subscriptions')).toHaveText('13');
  await expect(page.getByText('2 more paused or cancelled')).toBeVisible();

  // Next 30 days: the soonest first, folded after eight, and a total of every row.
  const upcoming = section(page, 'Next 30 days');
  await expect(charges(page)).toHaveCount(8);
  await expect(charges(page).first()).toContainText('Spotify Premium');
  await expect(charges(page).first()).toContainText('in 2 days');
  const showAll = upcoming.getByRole('button', { name: /^Show all \d+ charges$/ });
  const count = Number((await showAll.textContent())?.match(/\d+/)?.[0]);
  await showAll.click();
  await expect(charges(page)).toHaveCount(count);
  await expect(upcoming.getByText(`${count} charges`)).toBeVisible();
  // The paper comes every week, so it is in the list four times.
  await expect(charges(page).filter({ hasText: 'Sunday paper delivery' })).toHaveCount(4);
  await expect(charges(page).filter({ hasText: 'City Gym' })).toHaveCount(0);
  const amounts = await charges(page).locator('p.font-medium').allTextContents();
  const total = await upcoming.locator('strong').textContent();
  expect(sum(amounts.map(cents))).toBe(cents(total));

  // Categories: nine of them (the only Fitness plan is paused), adding up to the total.
  const legend = section(page, 'Spending by category').getByRole('listitem');
  await expect(legend).toHaveCount(9);
  await expect(legend.first()).toHaveText(/Software\$70\.8230%/);
  const perCategory = await legend.locator('span:nth-child(3)').allTextContents();
  expect(sum(perCategory.map(cents))).toBe(23929);
  await expect(slices(page)).toHaveCount(9);

  // The year ahead: twelve months as a table, and a bar for each month with charges.
  const projection = section(page, 'Next 12 months');
  await expect(projection.getByRole('table')).toBeHidden();
  await projection.getByText('Month-by-month figures').click();
  const months = projection.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(months).toHaveCount(12);
  await expect(months.first()).toContainText('(from today)');
  const [thisMonth = 0, ...laterMonths] = (await months.getByRole('cell').allTextContents()).map(
    cents,
  );
  // On the last days of a month nothing more may be due in it. Every later month has charges.
  for (const amount of laterMonths) expect(amount).toBeGreaterThan(0);
  await expect(bars(page)).toHaveCount(thisMonth > 0 ? 12 : 11);
});

test('follows a subscription being paused and resumed', async ({ page }) => {
  await openDemoDashboard(page);
  await expect(figure(page, 'Monthly total')).toHaveText('$239.29');

  await page.getByRole('link', { name: 'Subscriptions', exact: true }).click();
  await page.getByRole('button', { name: 'Pause Netflix' }).click();
  await expect(page.getByText('Netflix paused')).toBeVisible();
  await goToDashboard(page);

  // 239.29 - 17.99
  await expect(figure(page, 'Monthly total')).toHaveText('$221.30');
  await expect(figure(page, 'Active subscriptions')).toHaveText('12');
  await expect(page.getByText('3 more paused or cancelled')).toBeVisible();
  await expect(charges(page).filter({ hasText: 'Netflix' })).toHaveCount(0);

  await page.reload();
  await expect(figure(page, 'Monthly total')).toHaveText('$221.30');

  await page.getByRole('link', { name: 'Subscriptions', exact: true }).click();
  await page.getByRole('button', { name: 'Resume Netflix' }).click();
  await goToDashboard(page);
  await expect(figure(page, 'Monthly total')).toHaveText('$239.29');
});

test('opens a subscription from its coming charge', async ({ page }) => {
  await openDemoDashboard(page);

  await charges(page).getByRole('link', { name: 'Netflix' }).click();

  await expect(pageHeading(page)).toHaveText('Edit subscription');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Netflix');
});

test('says what a slice and a bar stand for when pointed at', async ({ page }) => {
  await openDemoDashboard(page);
  const tooltip = page.locator('.recharts-tooltip-wrapper');

  // The first slice is the biggest category.
  await slices(page).first().scrollIntoViewIfNeeded();
  const slice = await slices(page).first().boundingBox();
  if (!slice) throw new Error('The donut is not laid out');
  // A point on the ring itself: the middle of a slice's box can fall in the hole.
  await slices(page)
    .first()
    .hover({ position: { x: slice.width - 12, y: slice.height / 2 } });
  await expect(tooltip.filter({ hasText: 'Software' })).toContainText('$70.82 / month · 30%');

  // The last bar is the last month. The table has the same amount.
  const projection = section(page, 'Next 12 months');
  await projection.getByText('Month-by-month figures').click();
  const lastMonth = projection.getByRole('row').last();
  const month = await lastMonth.getByRole('rowheader').textContent();
  const amount = await lastMonth.getByRole('cell').textContent();
  await bars(page).last().hover();
  await expect(tooltip.filter({ hasText: month ?? '' })).toContainText(amount ?? '');
});

test('keeps the charts out of the way of the keyboard and of screen readers', async ({ page }) => {
  await openDemoDashboard(page);
  await expect(bars(page).last()).toBeVisible();
  await expect(slices(page).last()).toBeVisible();

  // Neither chart is exposed: the list and the table next to them carry the figures.
  for (const chart of await page.locator('.recharts-wrapper').all()) {
    await expect(chart.locator('xpath=ancestor::*[@aria-hidden="true"]')).toHaveCount(1);
  }
  await expect(page.getByRole('img')).toHaveCount(0);

  // Tab from the page heading to the end: every stop shows a focus ring, none is in a chart.
  await pageHeading(page).focus();
  const stops: string[] = [];
  for (let presses = 0; presses < 40; presses += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement ?? document.body;
      const style = getComputedStyle(element);
      return {
        name: element.textContent ?? '',
        inChart: element.closest('.recharts-wrapper') !== null,
        inMain: element.closest('main') !== null,
        hasFocusRing: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2,
      };
    });
    if (!stop.inMain) break;
    expect(stop.inChart, `"${stop.name}" is inside a chart`).toBe(false);
    expect(stop.hasFocusRing, `focus ring on "${stop.name}"`).toBe(true);
    stops.push(stop.name);
  }
  // The add button, eight charges, "Show all" and the table's switch.
  expect(stops).toHaveLength(11);
  expect(stops[0]).toBe('Add subscription');
  expect(stops.at(-1)).toBe('Month-by-month figures');

  // Both switches work from the keyboard.
  await page.getByText('Month-by-month figures').focus();
  await page.keyboard.press('Enter');
  await expect(section(page, 'Next 12 months').getByRole('table')).toBeVisible();
  await page.getByRole('button', { name: /^Show all/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Show fewer' })).toBeFocused();
  expect(await charges(page).count()).toBeGreaterThan(8);
});

/**
 * Everything inside a card on the dashboard that sticks out of it or is cut short: an
 * amount too wide for its box, a chart wider than its card. There should be nothing.
 */
const clippedContent = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main section, main dl > div')].flatMap((card) => {
      const frame = card.getBoundingClientRect();
      return [...card.querySelectorAll('p, li, dt, dd, td, th, h2, .recharts-wrapper')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          if (box.width === 0) return false;
          const sticksOut = box.left < frame.left - 0.5 || box.right > frame.right + 0.5;
          return sticksOut || element.scrollWidth > element.clientWidth + 1;
        })
        .map((element) => element.textContent.slice(0, 40));
    }),
  );

test('fits the screen and follows the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openDemoDashboard(page);
  await expect(bars(page).last()).toBeVisible();
  await expect(slices(page).last()).toBeVisible();
  await section(page, 'Next 30 days')
    .getByRole('button', { name: /^Show all/ })
    .click();
  await section(page, 'Next 12 months').getByText('Month-by-month figures').click();

  expect(await sidewaysOverflow(page), 'sideways overflow').toBe(0);
  expect(await clippedContent(page)).toEqual([]);

  // Side by side on a wide screen, one under the other on a narrow one.
  const upcoming = await section(page, 'Next 30 days').boundingBox();
  const categories = await section(page, 'Spending by category').boundingBox();
  if (!upcoming || !categories) throw new Error('The sections are not laid out');
  if (isMobile(page)) {
    expect(categories.y).toBeGreaterThan(upcoming.y + upcoming.height);
  } else {
    expect(categories.x).toBeGreaterThan(upcoming.x + upcoming.width);
    expect(Math.abs(categories.y - upcoming.y)).toBeLessThan(2);
  }

  // The sizes in between fit as well. Next to the sidebar, a 768px screen leaves the
  // dashboard less room than a phone does.
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('This test needs a fixed viewport');
  for (const width of isMobile(page) ? [320, 480, 640] : [768, 900, 1024, 1536]) {
    await page.setViewportSize({ width, height: viewport.height });
    // The charts take a moment to follow their cards to the new size.
    await expect.poll(() => clippedContent(page), { message: `cut off at ${width}px` }).toEqual([]);
    expect(await sidewaysOverflow(page), `sideways overflow at ${width}px`).toBe(0);
  }
  await page.setViewportSize(viewport);

  // The charts take their colours from the theme.
  const colors = () =>
    page.evaluate(() => {
      const color = (selector: string, property: 'fill' | 'stroke' | 'backgroundColor') => {
        const element = document.querySelector(selector);
        if (!element) throw new Error(`Nothing matches ${selector}`);
        return getComputedStyle(element)[property];
      };
      return {
        bar: color('.recharts-bar-rectangle path', 'fill'),
        slice: color('.recharts-pie-sector path', 'fill'),
        sliceGap: color('.recharts-pie-sector path', 'stroke'),
        axisLabel: color('.recharts-cartesian-axis-tick-value', 'fill'),
        swatch: color('main section ul li span[aria-hidden]', 'backgroundColor'),
        card: color('main section', 'backgroundColor'),
      };
    });
  const light = await colors();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await colors();

  for (const part of ['bar', 'slice', 'sliceGap', 'axisLabel', 'swatch', 'card'] as const) {
    expect(dark[part], `${part} in dark mode`).not.toBe(light[part]);
  }
  // The gaps between the slices are the colour of the card they are drawn on.
  expect(light.sliceGap).toBe(light.card);
  expect(dark.sliceGap).toBe(dark.card);
  // And the legend's dots match the slices.
  expect(light.swatch).toBe(light.slice);
  expect(dark.swatch).toBe(dark.slice);
});
