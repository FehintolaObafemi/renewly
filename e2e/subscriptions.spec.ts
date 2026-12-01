import { expect, test as base, type Locator, type Page } from '@playwright/test';

/**
 * Every test here also fails if the browser console shows an error, a request fails, or
 * anything is requested from another origin while it runs.
 */
const test = base.extend<{ problems: string[] }>({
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

/** A date `days` from today as YYYY-MM-DD, on the same calendar the browser uses. */
function dateInDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const pageHeading = (page: Page) => page.getByRole('heading', { level: 1 });
const list = (page: Page) => page.getByRole('list', { name: 'Subscriptions' });
const rows = (page: Page) => list(page).getByRole('listitem');
const row = (page: Page, name: string): Locator =>
  rows(page).filter({ has: page.getByRole('link', { name: `Edit ${name}`, exact: true }) });
const names = (page: Page) => list(page).getByRole('heading', { level: 2 });

interface NewSubscription {
  name: string;
  amount: string;
  category?: string;
  dueInDays?: number;
}

/** Adds a subscription through the form, starting from the list. */
async function addSubscription(page: Page, subscription: NewSubscription) {
  const { name, amount, category = 'Streaming', dueInDays = 10 } = subscription;
  await page
    .getByRole('link', { name: /^Add (your first )?subscription$/ })
    .first()
    .click();
  await expect(pageHeading(page)).toHaveText('Add subscription');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  await page.getByLabel('Next charge date').fill(dateInDays(dueInDays));
  await page.getByLabel('Category').selectOption(category);
  await page.getByRole('button', { name: 'Add subscription' }).click();
  await expect(row(page, name)).toBeVisible();
}

async function openEmptyList(page: Page) {
  await page.goto('./#/subscriptions');
  await expect(page.getByRole('heading', { name: 'No subscriptions yet' })).toBeVisible();
}

test('adds a subscription, and it is still there after a reload', async ({ page }) => {
  await openEmptyList(page);

  await addSubscription(page, { name: 'Netflix', amount: '17.99' });

  await expect(pageHeading(page)).toHaveText('Subscriptions');
  await expect(page.getByText('Netflix added')).toBeVisible();
  await expect(row(page, 'Netflix')).toContainText('$17.99 / month');
  await expect(row(page, 'Netflix')).toContainText('(in 10 days)');
  await expect(page.getByText('1 subscription', { exact: true })).toBeVisible();

  await page.reload();

  await expect(row(page, 'Netflix')).toContainText('$17.99 / month');
  await expect(page.getByText('Netflix added')).toHaveCount(0);
});

test('checks the form before saving and points at what is missing', async ({ page }) => {
  await page.goto('./#/subscriptions/new');
  await expect(pageHeading(page)).toHaveText('Add subscription');

  await page.getByRole('button', { name: 'Add subscription' }).click();

  await expect(page.getByRole('alert')).toContainText('Some fields need attention');
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription('Error: Enter a name');
  await expect(page.getByText('Enter a name')).toBeVisible();
  await expect(page.getByLabel('Amount', { exact: true })).toHaveAccessibleDescription(
    /Error: Enter an amount$/,
  );
  await expect(page.getByLabel('Next charge date')).toHaveAccessibleDescription(
    /Error: Choose the date of the next charge$/,
  );
  await expect(page.getByLabel('Category')).toHaveAccessibleDescription('Error: Choose a category');
  await expect(page.getByLabel('Start date')).not.toHaveAttribute('aria-invalid', 'true');

  // Putting the fields right clears the messages one by one, and then it saves.
  await name.fill('Spotify');
  await expect(page.getByText('Enter a name')).toHaveCount(0);
  await page.getByLabel('Amount', { exact: true }).fill('11,99');
  await page.getByLabel('Next charge date').fill(dateInDays(3));
  await page.getByLabel('Category').selectOption('Music');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add subscription' }).click();

  await expect(row(page, 'Spotify')).toContainText('$11.99 / month');
});

test('edits a subscription and keeps the old price in its history, across a reload', async ({
  page,
}) => {
  await openEmptyList(page);
  await addSubscription(page, { name: 'Netflix', amount: '15.49' });

  await page.getByRole('link', { name: 'Edit Netflix' }).click();
  await expect(pageHeading(page)).toHaveText('Edit subscription');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Netflix');
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('15.49');
  await expect(page.getByRole('heading', { name: 'Price history' })).toHaveCount(0);

  await page.getByLabel('Name', { exact: true }).fill('Netflix Premium');
  await page.getByLabel('Amount', { exact: true }).fill('22.99');
  await page.getByLabel('Billing cycle').selectOption('Yearly');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText('Netflix Premium saved')).toBeVisible();
  await expect(row(page, 'Netflix Premium')).toContainText('$22.99 / year');
  await expect(row(page, 'Netflix Premium')).toContainText('about $1.92 / month');

  await page.reload();
  await expect(row(page, 'Netflix Premium')).toContainText('$22.99 / year');

  await page.getByRole('link', { name: 'Edit Netflix Premium' }).click();
  const history = page.getByRole('region', { name: 'Price history' });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByRole('listitem')).toContainText('$15.49 until');
});

test('pauses, resumes and cancels a subscription, across a reload', async ({ page }) => {
  await openEmptyList(page);
  await addSubscription(page, { name: 'City Gym', amount: '39', category: 'Fitness' });
  const gym = row(page, 'City Gym');

  await page.getByRole('button', { name: 'Pause City Gym' }).click();
  await expect(gym).toContainText('Paused');
  await expect(gym).toContainText('No upcoming charge');
  await expect(page.getByText('City Gym paused')).toBeVisible();

  await page.reload();
  await expect(gym).toContainText('Paused');

  await page.getByRole('button', { name: 'Resume City Gym' }).click();
  await expect(gym).toContainText('Next charge');
  await expect(gym).not.toContainText('Paused');

  await page.getByRole('button', { name: 'Mark cancelled: City Gym' }).click();
  await expect(gym).toContainText('Cancelled');
  await expect(page.getByText('City Gym marked as cancelled')).toBeVisible();

  await page.reload();
  await expect(gym).toContainText('Cancelled');
  await expect(page.getByRole('button', { name: 'Reactivate City Gym' })).toBeVisible();
});

test('deletes a subscription only after it is confirmed', async ({ page }) => {
  await openEmptyList(page);
  await addSubscription(page, { name: 'Netflix', amount: '17.99' });
  await addSubscription(page, { name: 'Hulu', amount: '9.99', dueInDays: 5 });
  const dialog = page.getByRole('dialog');

  // Escape and Cancel both leave everything as it was.
  await page.getByRole('button', { name: 'Delete Hulu' }).click();
  await expect(dialog).toContainText('Delete Hulu?');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete Hulu' })).toBeFocused();

  await page.getByRole('button', { name: 'Delete Hulu' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);

  // Confirming deletes that one subscription and nothing else.
  await page.getByRole('button', { name: 'Delete Hulu' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'Netflix')).toBeVisible();
  await expect(page.getByText('Hulu deleted')).toBeVisible();
  await expect(pageHeading(page)).toBeFocused();

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'Hulu')).toHaveCount(0);
});

test('loads the demo data, then searches, filters and sorts it', async ({ page }) => {
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: 'Load demo data' }).click();

  await expect(pageHeading(page)).toHaveText('Subscriptions');
  await expect(rows(page)).toHaveCount(15);
  await expect(page.getByText('Demo data loaded: 15 subscriptions to explore')).toBeVisible();
  await expect(page.getByText('15 subscriptions', { exact: true })).toBeVisible();

  // Sorted by next charge to begin with: the soonest first, paused and cancelled last.
  await expect(names(page).first()).toHaveText('Spotify Premium');
  await expect(names(page).last()).toContainText('Dropbox Plus');

  // Search looks at the name and at the payment method.
  await page.getByLabel('Search').fill('apple');
  await expect(names(page)).toHaveText(['iCloud+ 200 GB', 'Apple Music']);
  await expect(page.getByText('2 of 15 subscriptions')).toBeVisible();

  await page.getByLabel('Search').fill('no such thing');
  await expect(page.getByText('No subscriptions match.')).toBeVisible();
  await page.getByRole('button', { name: 'show all subscriptions' }).click();
  await expect(rows(page)).toHaveCount(15);

  await page.getByLabel('Category').selectOption('Music');
  await expect(names(page)).toHaveText(['Spotify Premium', 'Apple Music']);
  await page.getByRole('button', { name: 'Show all' }).click();

  await page.getByLabel('Sort by').selectOption('Cost');
  await expect(names(page).first()).toHaveText('Adobe Creative Cloud');
  await page.getByLabel('Sort by').selectOption('Name');
  await expect(names(page).first()).toHaveText('Adobe Creative Cloud');
  await expect(names(page).nth(1)).toHaveText('Apple Music');
  await expect(names(page).last()).toHaveText('Xbox Game Pass Ultimate');

  // The filters are still set after a trip to the form and back.
  await page.getByLabel('Search').fill('news');
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Edit The New York Times' }).click();
  await expect(page.getByLabel('Days between charges')).toHaveValue('28');
  await page.getByRole('link', { name: 'Cancel', exact: true }).click();
  await expect(page.getByLabel('Search')).toHaveValue('news');
  await expect(rows(page)).toHaveCount(2);

  // Loading the demo again does not duplicate anything, and a reload keeps it all.
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(rows(page)).toHaveCount(15);
  await page.reload();
  await expect(rows(page)).toHaveCount(15);
});

test('can add and delete a subscription with the keyboard alone', async ({ page }) => {
  await page.goto('./#/subscriptions/new');
  await expect(pageHeading(page)).toHaveText('Add subscription');

  // Tab to the first field of the form, then fill it in without touching the mouse.
  const name = page.getByLabel('Name', { exact: true });
  for (let presses = 0; presses < 15; presses += 1) {
    await page.keyboard.press('Tab');
    if (await name.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(name).toBeFocused();
  await page.keyboard.type('Keyboard plan');
  await page.keyboard.press('Tab');
  await page.keyboard.type('4.50');
  await page.getByLabel('Next charge date').focus();
  await page.keyboard.type(
    new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
      .format(new Date(Date.now() + 9 * 24 * 60 * 60 * 1000))
      .replaceAll('/', ''),
  );
  await page.getByLabel('Category').focus();
  await page.keyboard.type('Gaming');
  await name.focus();
  await page.keyboard.press('Enter');

  await expect(row(page, 'Keyboard plan')).toContainText('$4.50 / month');

  // Delete it again: Enter opens the question, Tab moves from Cancel to Delete.
  await page.getByRole('button', { name: 'Delete Keyboard plan' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { name: 'No subscriptions yet' })).toBeVisible();
});

test('fits the screen, in light and in dark', async ({ page }) => {
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(rows(page)).toHaveCount(15);

  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow(), 'sideways overflow in the list').toBe(0);

  // No button in a row is cut off or pushed outside its card.
  const clipped = await rows(page).evaluateAll((items) =>
    items.flatMap((item) => {
      const card = item.getBoundingClientRect();
      return [...item.querySelectorAll('a, button')]
        .filter((control) => {
          const box = control.getBoundingClientRect();
          return (
            box.left < card.left ||
            box.right > card.right ||
            control.scrollWidth > control.clientWidth
          );
        })
        .map((control) => control.getAttribute('aria-label'));
    }),
  );
  expect(clipped).toEqual([]);

  await page.getByRole('link', { name: 'Edit Netflix', exact: true }).click();
  await expect(pageHeading(page)).toHaveText('Edit subscription');
  expect(await overflow(), 'sideways overflow in the form').toBe(0);

  // In dark mode the form, its fields and the confirmation dialog are dark as well.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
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
  expect(await lightness(page.getByLabel('Name', { exact: true }))).toBeLessThan(60);
  expect(await lightness(page.getByLabel('Category'))).toBeLessThan(60);

  await page.getByRole('link', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Netflix' }).click();
  expect(await lightness(page.getByRole('dialog'))).toBeLessThan(60);
  await page.keyboard.press('Escape');
});
