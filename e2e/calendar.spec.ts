import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import {
  addSubscription,
  dateInDays,
  expect,
  isMobile,
  pageHeading,
  sidewaysOverflow,
  test,
} from './support';

const grid = (page: Page): Locator => page.getByRole('table');
const dayButtons = (page: Page): Locator => grid(page).getByRole('button');
const monthHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 2, name: /^[A-Z][a-z]+ \d{4}$/ });
const nextMonth = (page: Page): Locator => page.getByRole('button', { name: 'Next month' });
const previousMonth = (page: Page): Locator => page.getByRole('button', { name: 'Previous month' });
const section = (page: Page, name: string | RegExp): Locator => page.getByRole('region', { name });

/** The date `days` from today, in the words the calendar uses for it. */
function dayInWords(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const today = new Date();
  return {
    /** "Saturday, December 5" */
    long: new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }).format(date),
    /** "December 2026" */
    month: new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(date),
    dayOfMonth: date.getDate(),
    /** How many times "Next month" has to be pressed to get there from the current month. */
    monthsAhead:
      (date.getFullYear() - today.getFullYear()) * 12 + (date.getMonth() - today.getMonth()),
  };
}

async function openCalendar(page: Page) {
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(pageHeading(page)).toHaveText('Calendar');
}

async function openDemoCalendar(page: Page) {
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(pageHeading(page)).toHaveText('Subscriptions');
  await openCalendar(page);
  await expect(grid(page)).toBeVisible();
}

/** Clicks the download button and returns the name and the text of the file that is saved. */
async function downloadCalendarFile(page: Page) {
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download calendar file' }).click();
  const download = await downloading;
  return {
    fileName: download.suggestedFilename(),
    file: await readFile(await download.path(), 'utf8'),
  };
}

const count = (file: string, line: RegExp) => file.split('\r\n').filter((l) => line.test(l)).length;

test('starts empty, then puts a subscription on the day it is charged', async ({ page }) => {
  await page.goto('./#/calendar');
  const empty = section(page, 'No subscriptions yet');
  await expect(empty).toBeVisible();
  await expect(grid(page)).toHaveCount(0);

  // Due today: whatever the date, that is in the month the calendar opens on.
  await addSubscription(page, {
    name: 'City Gym',
    amount: '30',
    category: 'Fitness',
    dueInDays: 0,
  });
  await openCalendar(page);

  const today = dayInWords(0);
  await expect(monthHeading(page)).toHaveText(today.month);
  await expect(grid(page)).toHaveAccessibleName(`Charges in ${today.month}`);
  const todayCell = grid(page).locator('td[aria-current="date"]');
  await expect(todayCell).toHaveCount(1);
  await expect(todayCell).toContainText(String(today.dayOfMonth));
  await expect(dayButtons(page).first()).toHaveAccessibleName(
    `Today, ${today.long}: 1 charge, $30.00. City Gym`,
  );
  await expect(dayButtons(page).first()).toHaveAttribute('aria-pressed', 'true');

  // The day that is picked is listed next to the calendar.
  const details = section(page, today.long);
  await expect(details).toContainText('today · 1 charge · $30.00');
  await expect(details.getByRole('listitem')).toHaveText(['City GymFitness$30.00']);

  // And it is all still there after a reload.
  await page.reload();
  await expect(dayButtons(page).first()).toHaveAccessibleName(/City Gym$/);
});

test('shows the charges of the day that is clicked, in any month', async ({ page }) => {
  await page.goto('./#/calendar');
  await addSubscription(page, {
    name: 'City Gym',
    amount: '30',
    category: 'Fitness',
    dueInDays: 0,
  });
  // Forty days on is always in a later month, and a yearly plan is charged there only once.
  await addSubscription(page, {
    name: 'Microsoft 365',
    amount: '129.99',
    category: 'Software',
    cycle: 'Yearly',
    dueInDays: 40,
  });
  await openCalendar(page);
  await expect(previousMonth(page)).toBeDisabled();

  const due = dayInWords(40);
  for (let presses = 0; presses < due.monthsAhead; presses += 1) await nextMonth(page).click();
  await expect(monthHeading(page)).toHaveText(due.month);
  await expect(previousMonth(page)).toBeEnabled();

  const day = dayButtons(page).filter({ hasText: 'Microsoft 365' });
  await expect(day).toHaveAccessibleName(new RegExp(`^${due.long}: \\d charges?, .*Microsoft 365`));
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  const details = section(page, due.long);
  await expect(details).toContainText('in 40 days');
  await expect(details.getByRole('link', { name: 'Microsoft 365' })).toBeVisible();
  await expect(details).toContainText('$129.99');

  // The calendar is still on that month and day after a visit to another screen.
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(pageHeading(page)).toHaveText('Dashboard');
  await openCalendar(page);
  await expect(monthHeading(page)).toHaveText(due.month);
  await expect(section(page, due.long)).toBeVisible();

  // "Today" leads back, and a day's charge leads to its subscription.
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(monthHeading(page)).toHaveText(dayInWords(0).month);
  await section(page, dayInWords(0).long).getByRole('link', { name: 'City Gym' }).click();
  await expect(pageHeading(page)).toHaveText('Edit subscription');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('City Gym');
});

test('lays the demo data out over the months', async ({ page }) => {
  await openDemoCalendar(page);

  // Next month is shown in full: every monthly plan once, the weekly paper four or five times.
  const now = new Date();
  const following = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(now.getFullYear(), now.getMonth() + 1, 1),
  );
  await nextMonth(page).click();
  await expect(monthHeading(page)).toHaveText(following);
  const summary = page.getByText(/^\d+ charges · \$[\d,.]+$/);
  await expect(summary).toBeVisible();
  const charges = Number((await summary.textContent())?.match(/^\d+/)?.[0]);
  expect(charges).toBeGreaterThanOrEqual(13);

  // Every charge is on a day button, and the days add up to the month.
  const names = await dayButtons(page).evaluateAll((buttons) =>
    buttons.map((button) => button.firstElementChild?.textContent ?? ''),
  );
  const perDay = names.map((name) => Number(/: (\d+) charges?/.exec(name)?.[1]));
  expect(perDay.reduce((total, n) => total + n, 0)).toBe(charges);
  expect(
    names.filter((name) => name.includes('Sunday paper delivery')).length,
  ).toBeGreaterThanOrEqual(4);
  expect(names.join(' ')).not.toContain('City Gym');
  expect(names.join(' ')).not.toContain('Dropbox');
});

test('exports every subscription, or just one, as a calendar file', async ({ page }) => {
  await openDemoCalendar(page);
  const panel = section(page, 'Add to your calendar');
  await expect(panel.getByLabel('Subscriptions to export')).toHaveValue('');

  const all = await downloadCalendarFile(page);
  expect(all.fileName).toBe('renewly-subscriptions.ics');
  expect(all.file.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
  expect(all.file.endsWith('END:VCALENDAR\r\n')).toBe(true);
  // One repeating event with a reminder for each of the 13 active demo subscriptions.
  expect(count(all.file, /^BEGIN:VEVENT$/)).toBe(13);
  expect(count(all.file, /^RRULE:FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/)).toBe(13);
  expect(count(all.file, /^TRIGGER:-P2DT15H$/)).toBe(13);
  expect(all.file).toContain('SUMMARY:Netflix: $17.99');
  expect(all.file).not.toContain('City Gym');
  expect(all.file.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  await expect(panel.getByRole('status')).toContainText(
    'renewly-subscriptions.ics is on its way to your downloads',
  );

  await panel.getByLabel('Subscriptions to export').selectOption('The New York Times');
  await expect(panel.getByRole('status')).toBeEmpty();
  const one = await downloadCalendarFile(page);
  expect(one.fileName).toBe('renewly-the-new-york-times.ics');
  expect(count(one.file, /^BEGIN:VEVENT$/)).toBe(1);
  expect(one.file).toContain('RRULE:FREQ=DAILY;INTERVAL=28\r\n');
  expect(one.file).toContain(`DTSTART;VALUE=DATE:${dateInDays(6).replaceAll('-', '')}\r\n`);
  expect(one.file).toContain('X-WR-CALNAME:Renewly: The New York Times\r\n');
});

test('can be used with the keyboard alone', async ({ page }) => {
  await openDemoCalendar(page);

  // Tab from the page heading: the month buttons first, then only the days with charges.
  await pageHeading(page).focus();
  const stops: string[] = [];
  for (let presses = 0; presses < 60; presses += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement ?? document.body;
      const style = getComputedStyle(element);
      return {
        name: element.getAttribute('aria-label') ?? element.textContent ?? '',
        isDay: element.closest('table') !== null,
        inMain: element.closest('main') !== null,
        hasFocusRing: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2,
      };
    });
    if (!stop.inMain) break;
    expect(stop.hasFocusRing, `focus ring on "${stop.name}"`).toBe(true);
    stops.push(stop.isDay ? 'day' : stop.name);
  }
  // "Previous month" and "Today" cannot be used in the current month, but they can be reached.
  expect(stops.slice(0, 3)).toEqual(['Previous month', 'Next month', 'Today']);
  const days = stops.filter((stop) => stop === 'day').length;
  expect(days).toBe(await dayButtons(page).count());
  expect(stops.at(-1)).toContain('Download calendar file');

  // Enter moves to the next month, and Enter on a day lists its charges.
  await nextMonth(page).focus();
  await page.keyboard.press('Enter');
  await expect(previousMonth(page)).toBeEnabled();
  const lastDay = dayButtons(page).last();
  await lastDay.focus();
  await page.keyboard.press('Enter');
  await expect(lastDay).toHaveAttribute('aria-pressed', 'true');
  const date = (await lastDay.locator('span').first().textContent())?.replace(/:.*/, '') ?? '';
  await expect(section(page, date)).toBeVisible();
});

/** Everything in the calendar that sticks out of its card or is cut short. There should be nothing. */
const clippedContent = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main section')].flatMap((card) => {
      const frame = card.getBoundingClientRect();
      return [...card.querySelectorAll('h2, p, li, th, td, button, select, table')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && (box.left < frame.left - 0.5 || box.right > frame.right + 0.5);
        })
        .map((element) => `${element.tagName}: ${element.textContent.slice(0, 40)}`);
    }),
  );

test('fits the screen and follows the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openDemoCalendar(page);
  await nextMonth(page).click();
  expect(await sidewaysOverflow(page), 'sideways overflow').toBe(0);
  expect(await clippedContent(page)).toEqual([]);

  // The days of a week are side by side, all the same width, at either size.
  const widths = await grid(page)
    .locator('tbody tr')
    .nth(1)
    .locator('td')
    .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().width)));
  expect(widths).toHaveLength(7);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  // Big enough to hit with a finger.
  const day = await dayButtons(page).first().boundingBox();
  expect(day?.width).toBeGreaterThanOrEqual(40);
  expect(day?.height).toBeGreaterThanOrEqual(44);

  // The day's charges are next to the calendar on a wide screen and under it on a narrow one.
  const calendar = await section(page, /^[A-Z][a-z]+ \d{4}$/).boundingBox();
  const exportPanel = await section(page, 'Add to your calendar').boundingBox();
  if (!calendar || !exportPanel) throw new Error('The sections are not laid out');
  if (isMobile(page)) {
    expect(exportPanel.y).toBeGreaterThan(calendar.y + calendar.height);
    // On a narrow screen a day shows a dot per charge, not names.
    await expect(
      dayButtons(page).first().locator('span.truncate, span.line-clamp-3').first(),
    ).toBeHidden();
  } else {
    expect(exportPanel.x).toBeGreaterThan(calendar.x + calendar.width);
    await expect(
      dayButtons(page).first().locator('span.truncate, span.line-clamp-3').first(),
    ).toBeVisible();
  }

  // The sizes in between fit as well.
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('This test needs a fixed viewport');
  for (const width of isMobile(page) ? [320, 480, 640] : [768, 900, 1024, 1536]) {
    await page.setViewportSize({ width, height: viewport.height });
    await expect.poll(() => clippedContent(page), { message: `cut off at ${width}px` }).toEqual([]);
    expect(await sidewaysOverflow(page), `sideways overflow at ${width}px`).toBe(0);
  }
  await page.setViewportSize(viewport);

  // Dark mode: the calendar, the day that is picked and the form are dark as well.
  const lightness = (locator: Locator) =>
    locator.evaluate((element) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('No 2D canvas');
      context.fillStyle = getComputedStyle(element).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
      return Math.round((red + green + blue) / 3);
    });
  const picked = dayButtons(page).and(page.locator('[aria-pressed="true"]'));
  expect(await lightness(picked)).toBeGreaterThan(200);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // The days change colour gradually, so give them a moment.
  await expect.poll(() => lightness(picked)).toBeLessThan(60);
  await expect.poll(() => lightness(dayButtons(page).last())).toBeLessThan(60);
  expect(await lightness(section(page, 'Add to your calendar'))).toBeLessThan(60);
  expect(await lightness(page.getByLabel('Subscriptions to export'))).toBeLessThan(60);
});
