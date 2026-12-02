import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import { db } from './db/db';
import { pageHeading, renderApp as renderAt } from './test/app';
import { resetDatabase } from './test/database';
import { makeSubscription } from './test/factories';
import { DARK_QUERY, stubMatchMedia } from './test/matchMedia';

beforeEach(resetDatabase);

/**
 * jsdom applies no CSS, so the desktop and the mobile shell are in the document at once:
 * the sidebar and its navigation first, then the mobile top bar and bottom bar.
 */
function shell() {
  const [sidebar, topBar, ...otherBanners] = screen.getAllByRole('banner');
  const [sidebarNav, bottomBar, ...otherNavs] = screen.getAllByRole('navigation', {
    name: 'Primary',
  });
  if (!sidebar || !topBar || !sidebarNav || !bottomBar) {
    throw new Error('Expected a sidebar, a top bar and two "Primary" navigations');
  }
  if (otherBanners.length > 0 || otherNavs.length > 0) {
    throw new Error('Found more banners or "Primary" navigations than the shell should have');
  }
  return { sidebar, topBar, sidebarNav, bottomBar };
}

/** The two navigations that list the screens: one per screen size. */
function navigations() {
  const { sidebarNav, bottomBar } = shell();
  return [sidebarNav, bottomBar];
}

const linkNames = (container: HTMLElement) =>
  within(container)
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('routes', () => {
  it.each([
    ['/', 'Dashboard'],
    ['/subscriptions', 'Subscriptions'],
    ['/subscriptions/new', 'Add subscription'],
    ['/calendar', 'Calendar'],
    ['/import', 'Import'],
    ['/insights', 'Insights'],
    ['/settings', 'Settings'],
    ['/welcome', 'Welcome to Renewly'],
    ['/no-such-page', 'Page not found'],
    ['/subscriptions/new/extra', 'Page not found'],
  ])('%s shows "%s"', (path, title) => {
    renderAt(path);
    expect(pageHeading()).toBe(title);
  });

  it('/subscriptions/:id shows the form for that subscription', async () => {
    const netflix = makeSubscription({ name: 'Netflix' });
    await db.subscriptions.add(netflix);
    renderAt(`/subscriptions/${netflix.id}`);

    expect(await screen.findByRole('form', { name: 'Edit subscription' })).toBeInTheDocument();
    expect(pageHeading()).toBe('Edit subscription');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Netflix');
  });

  it('/subscriptions/:id says so when there is no such subscription', async () => {
    renderAt('/subscriptions/3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Subscription not found' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['/', 'Dashboard · Renewly'],
    ['/subscriptions/new', 'Add subscription · Renewly'],
    ['/welcome', 'Welcome · Renewly'],
    ['/no-such-page', 'Page not found · Renewly'],
  ])('%s sets the browser tab title to "%s"', (path, title) => {
    renderAt(path);
    expect(document.title).toBe(title);
  });

  it.each(['/', '/subscriptions', '/calendar', '/import', '/insights', '/settings', '/nowhere'])(
    '%s has one main region and one top-level heading',
    (path) => {
      renderAt(path);
      expect(screen.getAllByRole('main')).toHaveLength(1);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    },
  );
});

describe('app shell', () => {
  it('lists every screen in the desktop sidebar', () => {
    renderAt('/');
    const { sidebar, sidebarNav } = shell();
    const links = within(sidebarNav).getAllByRole('link');

    expect(sidebar).toContainElement(sidebarNav);
    expect(links.map((link) => link.textContent)).toEqual([
      'Dashboard',
      'Subscriptions',
      'Calendar',
      'Import',
      'Insights',
      'Settings',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/subscriptions',
      '/calendar',
      '/import',
      '/insights',
      '/settings',
    ]);
  });

  it('puts five screens in the mobile bottom bar and Settings in the top bar', () => {
    renderAt('/');

    const { topBar, bottomBar } = shell();

    expect(linkNames(bottomBar)).toEqual([
      'Dashboard',
      'Subscriptions',
      'Calendar',
      'Import',
      'Insights',
    ]);
    expect(within(topBar).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );
  });

  it('marks the current screen, and only that one, in both navigations', () => {
    renderAt('/calendar');

    for (const navigation of navigations()) {
      const current = within(navigation)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page');
      expect(current.map((link) => link.textContent)).toEqual(['Calendar']);
    }
  });

  it('does not mark Dashboard on other screens, even though every path starts with "/"', () => {
    renderAt('/insights');
    const dashboard = within(shell().sidebarNav).getByRole('link', { name: 'Dashboard' });
    expect(dashboard).not.toHaveAttribute('aria-current');
  });

  it.each(['/subscriptions/new', '/subscriptions/3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b'])(
    'keeps Subscriptions marked at %s',
    (path) => {
      renderAt(path);
      for (const navigation of navigations()) {
        expect(within(navigation).getByRole('link', { name: 'Subscriptions' })).toHaveAttribute(
          'aria-current',
          'page',
        );
      }
    },
  );

  it('marks Settings in the sidebar and in the mobile top bar', () => {
    renderAt('/settings');
    const settingsLinks = screen.getAllByRole('link', { name: 'Settings' });

    expect(settingsLinks).toHaveLength(2);
    for (const link of settingsLinks) {
      expect(link).toHaveAttribute('aria-current', 'page');
    }
  });

  it('moves between screens from the sidebar', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const { sidebarNav } = shell();

    await user.click(within(sidebarNav).getByRole('link', { name: 'Insights' }));
    expect(pageHeading()).toBe('Insights');

    await user.click(within(sidebarNav).getByRole('link', { name: 'Settings' }));
    expect(pageHeading()).toBe('Settings');

    await user.click(within(sidebarNav).getByRole('link', { name: 'Dashboard' }));
    expect(pageHeading()).toBe('Dashboard');
  });

  it('moves between screens from the bottom bar and the top bar', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const { topBar, bottomBar } = shell();

    await user.click(within(bottomBar).getByRole('link', { name: 'Subscriptions' }));
    expect(pageHeading()).toBe('Subscriptions');

    await user.click(within(bottomBar).getByRole('link', { name: 'Import' }));
    expect(pageHeading()).toBe('Import');

    await user.click(within(topBar).getByRole('link', { name: 'Settings' }));
    expect(pageHeading()).toBe('Settings');
  });

  it('can be driven with the keyboard alone', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const calendar = within(shell().sidebarNav).getByRole('link', { name: 'Calendar' });

    calendar.focus();
    await user.keyboard('{Enter}');

    expect(pageHeading()).toBe('Calendar');
  });

  it('takes the logo back to the dashboard', async () => {
    const user = userEvent.setup();
    renderAt('/calendar');
    const { sidebar, topBar } = shell();

    await user.click(within(sidebar).getByRole('link', { name: 'Renewly' }));
    expect(pageHeading()).toBe('Dashboard');

    await user.click(within(shell().bottomBar).getByRole('link', { name: 'Calendar' }));
    await user.click(within(topBar).getByRole('link', { name: 'Renewly' }));
    expect(pageHeading()).toBe('Dashboard');
  });

  it('lets keyboard users skip the navigation as their very first step', async () => {
    const user = userEvent.setup();
    renderAt('/');

    await user.tab();
    expect(screen.getByRole('button', { name: 'Skip to main content' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('hides the decorative icons from assistive technology', () => {
    const { container } = renderAt('/');
    const icons = container.querySelectorAll('svg');

    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(icon).toHaveAttribute('aria-hidden', 'true');
    }
  });
});

describe('welcome screen', () => {
  it('stands alone, without the app navigation', () => {
    renderAt('/welcome');

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('promises that data stays on the device', () => {
    renderAt('/welcome');
    expect(screen.getByText(/no account and no server/i)).toBeInTheDocument();
  });

  it('leads to the dashboard', async () => {
    const user = userEvent.setup();
    renderAt('/welcome');

    await user.click(screen.getByRole('link', { name: 'Go to the dashboard' }));

    expect(pageHeading()).toBe('Dashboard');
    expect(shell().sidebarNav).toBeInTheDocument();
  });
});

describe('placeholder screens', () => {
  it.each(['/calendar', '/import', '/insights', '/settings'])('%s says what is coming', (path) => {
    renderAt(path);
    const comingSoon = screen.getByRole('region', { name: 'Coming soon' });
    expect(within(comingSoon).getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
  });

  it.each(['/', '/subscriptions', '/subscriptions/new', '/welcome'])(
    '%s is no longer a placeholder',
    (path) => {
      renderAt(path);
      expect(screen.queryByRole('region', { name: 'Coming soon' })).not.toBeInTheDocument();
    },
  );

  it('goes from the subscriptions list to the add form and back', async () => {
    const user = userEvent.setup();
    renderAt('/subscriptions');

    await user.click(screen.getByRole('link', { name: 'Add subscription' }));
    expect(pageHeading()).toBe('Add subscription');

    await user.click(await screen.findByRole('link', { name: 'Cancel' }));
    expect(pageHeading()).toBe('Subscriptions');
  });

  it('links from the empty dashboard to the welcome page and its demo data', async () => {
    const user = userEvent.setup();
    renderAt('/');

    await user.click(await screen.findByRole('link', { name: 'Try it with demo data' }));

    expect(pageHeading()).toBe('Welcome to Renewly');
    expect(screen.getByRole('button', { name: 'Load demo data' })).toBeInTheDocument();
  });

  it('offers a way home from an address that does not exist', async () => {
    const user = userEvent.setup();
    renderAt('/no-such-page');

    await user.click(screen.getByRole('link', { name: 'Go to the dashboard' }));

    expect(pageHeading()).toBe('Dashboard');
  });
});

describe('App', () => {
  afterEach(() => {
    window.location.hash = '';
    delete document.documentElement.dataset.theme;
  });

  it('starts on the dashboard', () => {
    render(<App />);
    expect(pageHeading()).toBe('Dashboard');
  });

  it('opens the screen named after the "#" in the address, as GitHub Pages needs', () => {
    window.location.hash = '#/settings';
    render(<App />);
    expect(pageHeading()).toBe('Settings');
  });

  it('writes the route after the "#" when moving around', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(within(shell().sidebarNav).getByRole('link', { name: 'Calendar' }));

    expect(window.location.hash).toBe('#/calendar');
    expect(window.location.pathname).toBe('/');
  });

  it('shows the dark theme on a device set to dark', () => {
    stubMatchMedia({ [DARK_QUERY]: true });
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('shows the light theme on a device set to light', () => {
    stubMatchMedia({ [DARK_QUERY]: false });
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
