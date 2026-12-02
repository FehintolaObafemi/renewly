import type { BrowserContext, Locator, Page } from '@playwright/test';
import { addSubscription, expect, pageHeading, sidewaysOverflow, test } from './support';

const banner = (page: Page): Locator => page.getByRole('region', { name: 'Coming up' });
const reminderSettings = (page: Page): Locator => page.getByRole('region', { name: 'Reminders' });

/** Lets this site show notifications, as a person does by answering "Allow". */
async function allowNotifications(context: BrowserContext, baseURL: string | undefined) {
  await context.grantPermissions(['notifications'], { origin: new URL(baseURL ?? '').origin });
}

/** The notifications that are on show right now, as the device's notification list has them. */
const shownNotifications = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const notifications = await registration.getNotifications();
    return notifications.map(({ title, body }) => ({ title, body }));
  });

/** Clears the device's notification list, as a person does by swiping them away. */
const clearNotifications = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    for (const notification of await registration.getNotifications()) notification.close();
  });

test('reminds of a charge that is three days away or less, on every screen', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'No subscriptions yet' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  // Four days away is too far for a reminder, three days is not.
  await addSubscription(page, { name: 'Disney+', amount: '13.99', dueInDays: 4 });
  await expect(banner(page)).toHaveCount(0);
  await addSubscription(page, { name: 'Netflix', amount: '17.99', dueInDays: 3 });
  await expect(banner(page)).toContainText('Netflix renews in 3 days');
  await expect(banner(page)).toContainText('$17.99 on ');

  for (const screen of ['Dashboard', 'Calendar', 'Import', 'Insights']) {
    await page.getByRole('link', { name: screen, exact: true }).click();
    await expect(pageHeading(page)).toHaveText(screen);
    await expect(banner(page)).toContainText('Netflix renews in 3 days');
  }
  // The banner is above the page's own content, not part of it.
  await expect(page.getByRole('main').getByRole('region', { name: 'Coming up' })).toHaveCount(0);
  const bannerBox = await banner(page).boundingBox();
  const headingBox = await pageHeading(page).boundingBox();
  expect((bannerBox?.y ?? 0) + (bannerBox?.height ?? 0)).toBeLessThanOrEqual(headingBox?.y ?? 0);
  expect(await sidewaysOverflow(page)).toBe(0);

  // It is still there after a reload, and it leads to the calendar.
  await page.reload();
  await banner(page).getByRole('link', { name: 'See the calendar' }).click();
  await expect(pageHeading(page)).toHaveText('Calendar');
  await expect(banner(page).getByRole('link')).toHaveCount(0);
});

test('lists several charges, and stays away once it is dismissed', async ({ page }) => {
  await page.goto('./');
  await addSubscription(page, { name: 'Spotify', amount: '11.99', dueInDays: 1 });
  await addSubscription(page, { name: 'Netflix', amount: '17.99', dueInDays: 3 });
  await addSubscription(page, { name: 'City Gym', amount: '39', dueInDays: 0 });

  await expect(banner(page)).toContainText('3 charges are coming up');
  await expect(banner(page).getByRole('listitem')).toHaveText([
    'City Gym: today, $39.00',
    'Spotify: tomorrow, $11.99',
    'Netflix: in 3 days, $17.99',
  ]);

  // With the keyboard: the dismiss button is the stop after the link, and shows a focus ring.
  const dismiss = banner(page).getByRole('button', { name: 'Dismiss the reminder' });
  await banner(page).getByRole('link', { name: 'See the calendar' }).focus();
  await page.keyboard.press('Tab');
  await expect(dismiss).toBeFocused();
  expect(await dismiss.evaluate((button) => getComputedStyle(button).outlineStyle)).toBe('solid');
  await page.keyboard.press('Enter');
  await expect(banner(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByText('Monthly total')).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  // Dismissing lasts until the app is opened again.
  await page.reload();
  await expect(banner(page)).toContainText('3 charges are coming up');
});

test('asks for permission to notify only in the settings', async ({ page }) => {
  await page.goto('./');
  await addSubscription(page, { name: 'Netflix', amount: '17.99', dueInDays: 2 });
  await expect(banner(page)).toContainText('Netflix renews in 2 days');
  // Nobody has been asked anything so far.
  expect(await page.evaluate(() => Notification.permission)).toBe('default');

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const settings = reminderSettings(page);
  await expect(settings).toContainText(
    'Renewly reminds you of charges that are due in the next 3 days',
  );
  await expect(settings.getByRole('status')).toHaveText('Notifications are off.');

  // A browser without a person in front of it answers the question with "no".
  await settings.getByRole('button', { name: 'Turn on notifications' }).click();
  await expect(settings.getByRole('status')).toHaveText('Notifications are blocked.');
  await expect(settings).toContainText(
    'allow notifications for this site in your browser’s settings',
  );
  await expect(settings.getByRole('button')).toHaveCount(0);
  // The reminder in the app does not depend on it.
  await expect(banner(page)).toContainText('Netflix renews in 2 days');
});

test('notifies once per charge when notifications are allowed', async ({
  page,
  context,
  baseURL,
}) => {
  await allowNotifications(context, baseURL);
  await page.goto('./#/settings');
  await expect(reminderSettings(page).getByRole('status')).toHaveText('Notifications are on.');
  await expect(reminderSettings(page).getByRole('button')).toHaveCount(0);
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(await shownNotifications(page)).toEqual([]);

  // A charge comes within reach: one notification, there and then.
  await addSubscription(page, { name: 'Netflix', amount: '17.99', dueInDays: 1 });
  await expect.poll(() => shownNotifications(page)).toHaveLength(1);
  const [notification] = await shownNotifications(page);
  expect(notification?.title).toBe('Netflix renews tomorrow');
  expect(notification?.body).toMatch(/^\$17\.99 on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);

  // Opening the app again does not notify again, on any screen.
  await clearNotifications(page);
  for (const route of ['./', './#/calendar', './#/subscriptions']) {
    await page.goto(route);
    await page.reload();
    await expect(banner(page)).toContainText('Netflix renews tomorrow');
    await page.waitForTimeout(300);
    expect(await shownNotifications(page), `notifications after opening ${route}`).toEqual([]);
  }

  // Another charge gets a notification of its own, and only that one is in it.
  await addSubscription(page, { name: 'Spotify', amount: '11.99', dueInDays: 0 });
  await expect.poll(() => shownNotifications(page)).toHaveLength(1);
  const [second] = await shownNotifications(page);
  expect(second?.title).toBe('Spotify renews today');
  expect(second?.body).toMatch(/^\$11\.99 on /);
});

test('notifies about what is due as soon as notifications are turned on', async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto('./');
  await addSubscription(page, { name: 'Netflix', amount: '17.99', dueInDays: 3 });
  await addSubscription(page, { name: 'Spotify', amount: '11.99', dueInDays: 1 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(reminderSettings(page).getByRole('status')).toHaveText('Notifications are off.');

  // The person presses the button and answers the browser's question with "Allow".
  await allowNotifications(context, baseURL);
  await reminderSettings(page).getByRole('button', { name: 'Turn on notifications' }).click();

  await expect(reminderSettings(page).getByRole('status')).toHaveText('Notifications are on.');
  await expect.poll(() => shownNotifications(page)).toHaveLength(1);
  expect(await shownNotifications(page)).toEqual([
    {
      title: '2 charges are coming up',
      body: 'Spotify: tomorrow, $11.99\nNetflix: in 3 days, $17.99',
    },
  ]);
});

test('makes a click on a notification lead back to the app', async ({ request }) => {
  // A click on a notification is handled by the service worker, which nothing here can
  // reach. What can be checked is that the built worker loads the script that handles it.
  const worker = await (await request.get('./sw.js')).text();
  expect(worker).toContain('importScripts("notification-click.js")');

  const handler = await request.get('./notification-click.js');
  expect(handler.ok()).toBe(true);
  expect(await handler.text()).toContain("addEventListener('notificationclick'");
});
