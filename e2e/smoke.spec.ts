import { expect, test, type Page } from '@playwright/test';

/** The six destinations, in the order the tour below visits them (ending back at the start). */
const SCREENS = [
  { link: 'Subscriptions', hash: '#/subscriptions' },
  { link: 'Calendar', hash: '#/calendar' },
  { link: 'Import', hash: '#/import' },
  { link: 'Insights', hash: '#/insights' },
  { link: 'Settings', hash: '#/settings' },
  { link: 'Dashboard', hash: '#/' },
] as const;

const ROUTES = [
  '/',
  '/subscriptions',
  '/subscriptions/new',
  '/subscriptions/3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b',
  '/calendar',
  '/import',
  '/insights',
  '/settings',
  '/welcome',
  '/no-such-page',
] as const;

const pageHeading = (page: Page) => page.getByRole('heading', { level: 1 });

/** True for the "mobile" project (375px wide), false for "desktop" (1280px wide). */
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

/** Records everything a user would see as an error in the browser console. */
function watchForErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console error: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`uncaught error: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  return errors;
}

/** Records every request that leaves the app's own origin. There must never be any. */
function watchForExternalRequests(page: Page, appUrl: string): string[] {
  const appOrigin = new URL(appUrl).origin;
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
    if (isWeb && url.origin !== appOrigin) external.push(request.url());
  });
  return external;
}

/** The colour of the page background and of body text, as sRGB lightness from 0 to 255. */
async function pageLightness(page: Page): Promise<{ background: number; text: number }> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No 2D canvas');
    // Painting a pixel converts any CSS colour (the theme uses oklch) to plain sRGB.
    const lightness = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
      return Math.round((red + green + blue) / 3);
    };
    const body = getComputedStyle(document.body);
    return { background: lightness(body.backgroundColor), text: lightness(body.color) };
  });
}

test('opens every screen from the navigation with a clean console', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('This test needs baseURL from playwright.config.ts');
  const errors = watchForErrors(page);
  const external = watchForExternalRequests(page, baseURL);

  await page.goto('./');
  await expect(pageHeading(page)).toHaveText('Dashboard');
  await expect(page).toHaveTitle('Dashboard · Renewly');

  for (const { link, hash } of SCREENS) {
    const navLink = page.getByRole('link', { name: link, exact: true });
    await navLink.click();

    await expect(pageHeading(page)).toHaveText(link);
    await expect(page).toHaveTitle(`${link} · Renewly`);
    await expect(navLink).toHaveAttribute('aria-current', 'page');
    expect(new URL(page.url()).pathname).toBe('/renewly/');
    expect(new URL(page.url()).hash).toBe(hash);
  }

  // Let the service worker finish caching the app, so its requests are checked too.
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('shows the navigation that suits the screen size', async ({ page }) => {
  await page.goto('./');
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('This test needs a fixed viewport');

  // Only one of the two "Primary" navigations is ever displayed.
  const navigation = page.getByRole('navigation', { name: 'Primary' });
  await expect(navigation).toHaveCount(1);
  const box = await navigation.boundingBox();
  if (!box) throw new Error('The navigation is not laid out');

  if (isMobile(page)) {
    // A bar across the bottom edge, plus a top bar that holds Settings.
    expect(box.width).toBe(viewport.width);
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    await expect(navigation.getByRole('link')).toHaveCount(5);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0);
  } else {
    // A sidebar down the left edge that holds all six destinations.
    expect(box.x).toBeLessThan(50);
    expect(box.x + box.width).toBeLessThan(viewport.width / 3);
    await expect(navigation.getByRole('link')).toHaveCount(6);
    await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(1);
  }

  // The current screen stands out by more than its aria-current attribute.
  const colorOf = (name: string) =>
    navigation
      .getByRole('link', { name, exact: true })
      .evaluate((el) => getComputedStyle(el).color);
  expect(await colorOf('Dashboard')).not.toBe(await colorOf('Calendar'));
  expect(await colorOf('Calendar')).toBe(await colorOf('Insights'));

  // No label is cut short, at either size.
  const clipped = await navigation
    .getByRole('link')
    .evaluateAll((links) =>
      links
        .filter((link) =>
          [link, ...link.querySelectorAll('span')].some((el) => el.scrollWidth > el.clientWidth),
        )
        .map((link) => link.textContent),
    );
  expect(clipped).toEqual([]);
});

test('fits every screen without scrolling sideways', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(`./#${route}`);
    await expect(pageHeading(page)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `sideways overflow at ${route}`).toBe(0);
  }
});

test('keeps the last content clear of the navigation', async ({ page }) => {
  await page.goto('./#/subscriptions/new');
  const lastLink = page.getByRole('link', { name: 'Cancel', exact: true });
  await lastLink.scrollIntoViewIfNeeded();

  const linkBox = await lastLink.boundingBox();
  const navBox = await page.getByRole('navigation', { name: 'Primary' }).boundingBox();
  if (!linkBox || !navBox) throw new Error('Expected the link and the navigation to be laid out');

  const overlapsSideways =
    linkBox.x < navBox.x + navBox.width && navBox.x < linkBox.x + linkBox.width;
  const overlapsVertically =
    linkBox.y < navBox.y + navBox.height && navBox.y < linkBox.y + linkBox.height;
  expect(overlapsSideways && overlapsVertically).toBe(false);
});

test('opens deep links and survives a reload, as it must on GitHub Pages', async ({ page }) => {
  await page.goto('./#/calendar');
  await expect(pageHeading(page)).toHaveText('Calendar');

  await page.reload();
  await expect(pageHeading(page)).toHaveText('Calendar');

  // A link to one subscription opens its screen. This one does not exist, and the screen
  // says so once it has looked.
  await page.goto('./#/subscriptions/3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b');
  await expect(pageHeading(page)).toHaveText('Subscription not found');

  await page.goBack();
  await expect(pageHeading(page)).toHaveText('Calendar');
});

test('shows a helpful screen for an address that does not exist', async ({ page }) => {
  await page.goto('./#/no-such-page');
  await expect(pageHeading(page)).toHaveText('Page not found');

  await page.getByRole('link', { name: 'Go to the dashboard' }).click();
  await expect(pageHeading(page)).toHaveText('Dashboard');
});

test('shows the welcome screen on its own and leads into the app', async ({ page }) => {
  await page.goto('./#/welcome');
  await expect(pageHeading(page)).toHaveText('Welcome to Renewly');
  await expect(page.getByRole('navigation')).toHaveCount(0);

  await page.getByRole('link', { name: 'Go to the dashboard' }).click();
  await expect(pageHeading(page)).toHaveText('Dashboard');
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
});

test('follows the device between light and dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await pageLightness(page);
  expect(dark.background).toBeLessThan(40);
  expect(dark.text).toBeGreaterThan(215);

  // The device switches while the app is open: no reload needed.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const light = await pageLightness(page);
  expect(light.background).toBeGreaterThan(215);
  expect(light.text).toBeLessThan(40);
});

test('can be used with the keyboard alone', async ({ page }) => {
  await page.goto('./');
  await expect(pageHeading(page)).toHaveText('Dashboard');

  // The first Tab reveals a way past the navigation.
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('button', { name: 'Skip to main content' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  // Starting again from the top, Tab alone reaches the navigation, and every stop on the
  // way there shows a clear focus ring.
  await page.reload();
  await expect(pageHeading(page)).toHaveText('Dashboard');
  const stops: string[] = [];
  for (let presses = 0; presses < 20 && stops.at(-1) !== 'Calendar'; presses += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const element = document.activeElement ?? document.body;
      const style = getComputedStyle(element);
      return {
        name: element.getAttribute('aria-label') ?? element.textContent ?? '',
        hasFocusRing: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2,
      };
    });
    expect(stop.hasFocusRing, `focus ring on "${stop.name}"`).toBe(true);
    stops.push(stop.name);
  }
  expect(stops.at(-1)).toBe('Calendar');

  await page.keyboard.press('Enter');
  await expect(pageHeading(page)).toHaveText('Calendar');
});

test('is set up as an installable app under the /renewly/ path', async ({ page, request }) => {
  await page.goto('./');

  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(scope).pathname).toBe('/renewly/');

  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/renewly/manifest.webmanifest');
  const manifest: unknown = await (await request.get(href ?? '')).json();
  expect(manifest).toMatchObject({
    name: 'Renewly',
    display: 'standalone',
    start_url: '/renewly/',
    scope: '/renewly/',
  });
});
