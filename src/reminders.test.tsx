import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, SETTINGS_KEY } from './db/db';
import { getSettings } from './db/settingsRepository';
import * as repository from './db/subscriptionRepository';
import { reminderKey } from './lib/reminders';
import { settingsSchema, type Subscription } from './lib/schemas';
import { freezeToday, pageHeading, renderApp } from './test/app';
import { resetDatabase } from './test/database';
import { makeSubscription } from './test/factories';
import { stubNotifications, stubServiceWorker } from './test/notifications';

/**
 * Reminders from end to end, through the whole app: the banner above every screen, and the
 * notifications that are sent once per charge when the browser allows them.
 */

beforeEach(async () => {
  await resetDatabase();
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

const netflix = makeSubscription({
  name: 'Netflix',
  amountCents: 1799,
  nextChargeDate: '2025-06-18',
});
const spotify = makeSubscription({
  name: 'Spotify',
  amountCents: 1000,
  currency: 'EUR',
  nextChargeDate: '2025-06-16',
});
const paper = makeSubscription({
  name: 'Sunday paper',
  amountCents: 450,
  cycle: 'weekly',
  nextChargeDate: '2025-06-15',
});
/** Due in four days: one day too far for the default reminder of three. */
const disney = makeSubscription({ name: 'Disney+', nextChargeDate: '2025-06-19' });

const keyOf = (subscription: Subscription) =>
  reminderKey({ subscriptionId: subscription.id, date: subscription.nextChargeDate });

async function openApp(path: string, ...subscriptions: Subscription[]) {
  await db.subscriptions.bulkAdd(subscriptions);
  return renderApp(path);
}

const findBanner = () => screen.findByRole('region', { name: 'Coming up' });
const queryBanner = () => screen.queryByRole('region', { name: 'Coming up' });
const dismiss = () => screen.getByRole('button', { name: 'Dismiss the reminder' });

/** Waits long enough for a reminder to have been shown if one was going to be. */
async function settle() {
  await screen.findByRole('heading', { level: 1 });
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('the reminder banner', () => {
  it('names a charge that is three days away or less', async () => {
    await openApp('/', netflix);

    const banner = await findBanner();
    expect(banner).toHaveTextContent('Netflix renews in 3 days');
    expect(banner).toHaveTextContent('$17.99 on Wed, Jun 18');
  });

  it('is there on every screen of the app', async () => {
    const user = userEvent.setup();
    await openApp('/', netflix);
    await findBanner();

    for (const screenName of ['Subscriptions', 'Calendar', 'Import', 'Insights', 'Settings']) {
      const [link] = screen.getAllByRole('link', { name: screenName });
      if (!link) throw new Error(`No link to ${screenName}`);
      await user.click(link);
      expect(pageHeading()).toBe(screenName);
      expect(queryBanner()).toHaveTextContent('Netflix renews in 3 days');
    }
  });

  it('sits above the screen, outside its main content', async () => {
    await openApp('/', netflix);
    const banner = await findBanner();

    expect(screen.getByRole('main')).not.toContainElement(banner);
    expect(
      banner.compareDocumentPosition(screen.getByRole('main')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('is not on the welcome screen', async () => {
    await openApp('/welcome', netflix);
    await screen.findByRole('heading', { level: 1, name: 'Welcome to Renewly' });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(queryBanner()).not.toBeInTheDocument();
  });

  it('says nothing when no charge is that close', async () => {
    await openApp('/subscriptions', disney);
    await screen.findByRole('list', { name: 'Subscriptions' });

    expect(queryBanner()).not.toBeInTheDocument();
  });

  it('says nothing when there are no subscriptions', async () => {
    await openApp('/');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    expect(queryBanner()).not.toBeInTheDocument();
  });

  it('leaves out paused and cancelled subscriptions', async () => {
    await openApp(
      '/subscriptions',
      { ...netflix, status: 'paused' },
      { ...spotify, status: 'cancelled' },
    );
    await screen.findByRole('list', { name: 'Subscriptions' });

    expect(queryBanner()).not.toBeInTheDocument();
  });

  it('counts several charges and lists them soonest first', async () => {
    await openApp('/', netflix, spotify, paper, disney);

    const banner = await findBanner();
    expect(banner).toHaveTextContent('3 charges are coming up');
    expect(
      within(banner)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Sunday paper: today, $4.50',
      'Spotify: tomorrow, €10.00',
      'Netflix: in 3 days, $17.99',
    ]);
  });

  it('names three charges and counts the rest', async () => {
    const many = [1, 2, 3, 4, 5].map((n) =>
      makeSubscription({ name: `Plan ${n}`, nextChargeDate: '2025-06-16' }),
    );
    await openApp('/', ...many);

    const banner = await findBanner();
    expect(banner).toHaveTextContent('5 charges are coming up');
    expect(
      within(banner)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Plan 1: tomorrow, $10.00',
      'Plan 2: tomorrow, $10.00',
      'Plan 3: tomorrow, $10.00',
      'and 2 more',
    ]);
  });

  it('reaches as far ahead as the settings say', async () => {
    await db.settings.put(settingsSchema.parse({ reminderDaysBefore: 4 }), SETTINGS_KEY);
    await openApp('/', disney);

    expect(await findBanner()).toHaveTextContent('Disney+ renews in 4 days');
  });

  it('only names what is due today when the settings say 0 days', async () => {
    await db.settings.put(settingsSchema.parse({ reminderDaysBefore: 0 }), SETTINGS_KEY);
    await openApp('/', spotify, paper);

    const banner = await findBanner();
    expect(banner).toHaveTextContent('Sunday paper renews today');
    expect(banner).not.toHaveTextContent('Spotify');
  });

  it('leads to the calendar, except from the calendar itself', async () => {
    const user = userEvent.setup();
    await openApp('/', netflix);

    await user.click(within(await findBanner()).getByRole('link', { name: 'See the calendar' }));

    expect(pageHeading()).toBe('Calendar');
    expect(queryBanner()).toHaveTextContent('Netflix renews in 3 days');
    expect(screen.queryByRole('link', { name: 'See the calendar' })).not.toBeInTheDocument();
  });

  it('goes away when it is dismissed, and stays away on other screens', async () => {
    const user = userEvent.setup();
    await openApp('/', netflix);
    await findBanner();

    await user.click(dismiss());
    expect(queryBanner()).not.toBeInTheDocument();

    const [subscriptions] = screen.getAllByRole('link', { name: 'Subscriptions' });
    if (!subscriptions) throw new Error('No link to Subscriptions');
    await user.click(subscriptions);
    await screen.findByRole('list', { name: 'Subscriptions' });
    expect(queryBanner()).not.toBeInTheDocument();
  });

  it('is back the next time the app is opened', async () => {
    const user = userEvent.setup();
    const first = await openApp('/', netflix);
    await findBanner();
    await user.click(dismiss());
    first.unmount();

    renderApp('/');

    expect(await findBanner()).toHaveTextContent('Netflix renews in 3 days');
  });

  it('still brings up a charge that comes within reach after the others were dismissed', async () => {
    const user = userEvent.setup();
    await openApp('/', netflix);
    await findBanner();
    await user.click(dismiss());

    await db.subscriptions.add(spotify);

    const banner = await findBanner();
    expect(banner).toHaveTextContent('Spotify renews tomorrow');
    expect(banner).not.toHaveTextContent('Netflix');
  });

  it('follows the subscriptions as they change', async () => {
    await openApp('/', netflix, spotify);
    expect(await findBanner()).toHaveTextContent('2 charges are coming up');

    await repository.setSubscriptionStatus(spotify.id, 'paused');
    await waitFor(() => expect(queryBanner()).toHaveTextContent('Netflix renews in 3 days'));

    await repository.deleteSubscription(netflix.id);
    await waitFor(() => expect(queryBanner()).not.toBeInTheDocument());
  });

  it('counts the days down as they pass', async () => {
    await openApp('/', netflix);
    expect(await findBanner()).toHaveTextContent('Netflix renews in 3 days');

    // The app is left open overnight.
    vi.setSystemTime(new Date(2025, 5, 17, 8, 0, 0));
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(queryBanner()).toHaveTextContent('Netflix renews tomorrow'));
  });

  it('can be dismissed from the keyboard, which then carries on from the screen', async () => {
    const user = userEvent.setup();
    await openApp('/', netflix);
    await findBanner();

    dismiss().focus();
    await user.keyboard('{Enter}');

    expect(queryBanner()).not.toBeInTheDocument();
    // The button is gone. The focus moves on to the screen instead of being lost.
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('needs no permission: it is there when notifications are off, blocked or missing', async () => {
    for (const permission of ['default', 'denied'] as const) {
      stubNotifications(permission);
      const view = await openApp('/', netflix);
      expect(await findBanner()).toHaveTextContent('Netflix renews in 3 days');
      view.unmount();
      await resetDatabase();
    }
  });
});

describe('notifications', () => {
  it('sends one when the app opens with a charge coming up', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', netflix, disney);

    await waitFor(() => expect(browser.shown).toHaveLength(1));
    expect(browser.shown[0]).toMatchObject({
      title: 'Netflix renews in 3 days',
      body: '$17.99 on Wed, Jun 18',
      tag: keyOf(netflix),
    });
  });

  it('records the charge it has notified about in the settings', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', netflix, disney);
    await waitFor(() => expect(browser.shown).toHaveLength(1));

    expect((await getSettings()).notifiedKeys).toEqual([keyOf(netflix)]);
  });

  it('never notifies about the same charge twice, however often the app is opened', async () => {
    const errors = vi.spyOn(console, 'error');
    const browser = stubNotifications('granted');
    const first = await openApp('/', netflix);
    await waitFor(() => expect(browser.shown).toHaveLength(1));
    first.unmount();

    for (const path of ['/', '/calendar', '/subscriptions']) {
      const view = renderApp(path);
      await settle();
      view.unmount();
    }

    expect(browser.shown).toHaveLength(1);
    expect((await getSettings()).notifiedKeys).toEqual([keyOf(netflix)]);
    // Having nothing new to say is the normal case, not a failure.
    expect(errors).not.toHaveBeenCalled();
  });

  it('puts several charges into a single notification', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', netflix, spotify, paper);

    await waitFor(() => expect(browser.shown).toHaveLength(1));
    expect(browser.shown[0]).toMatchObject({
      title: '3 charges are coming up',
      body: 'Sunday paper: today, $4.50\nSpotify: tomorrow, €10.00\nNetflix: in 3 days, $17.99',
    });
    expect((await getSettings()).notifiedKeys.sort()).toEqual(
      [keyOf(netflix), keyOf(spotify), keyOf(paper)].sort(),
    );
  });

  it('notifies about a charge that comes up later, and only about that one', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', netflix);
    await waitFor(() => expect(browser.shown).toHaveLength(1));

    await db.subscriptions.add(spotify);

    await waitFor(() => expect(browser.shown).toHaveLength(2));
    expect(browser.shown[1]).toMatchObject({
      title: 'Spotify renews tomorrow',
      body: '€10.00 on Mon, Jun 16',
    });
  });

  it('notifies about the next charge of the same subscription when its time comes', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', paper);
    await waitFor(() => expect(browser.shown).toHaveLength(1));
    expect(browser.shown[0]?.title).toBe('Sunday paper renews today');

    // Four days on, next Sunday's paper is three days away.
    vi.setSystemTime(new Date(2025, 5, 19, 9, 0, 0));
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(browser.shown).toHaveLength(2));
    expect(browser.shown[1]).toMatchObject({
      title: 'Sunday paper renews in 3 days',
      body: '$4.50 on Sun, Jun 22',
    });
  });

  it('sends nothing when no charge is close enough', async () => {
    const browser = stubNotifications('granted');
    await openApp('/', disney);
    await settle();

    expect(browser.shown).toEqual([]);
    expect((await getSettings()).notifiedKeys).toEqual([]);
  });

  it.each(['default', 'denied'] as const)(
    'sends nothing, and records nothing, while permission is "%s"',
    async (permission) => {
      const browser = stubNotifications(permission);
      await openApp('/', netflix);
      await findBanner();
      await settle();

      expect(browser.shown).toEqual([]);
      expect(browser.requests).toBe(0);
      expect((await getSettings()).notifiedKeys).toEqual([]);
    },
  );

  it('never asks for permission by itself', async () => {
    const browser = stubNotifications('default', { answer: 'granted' });
    const user = userEvent.setup();
    await openApp('/', netflix);
    await findBanner();

    for (const screenName of ['Subscriptions', 'Calendar', 'Dashboard']) {
      const [link] = screen.getAllByRole('link', { name: screenName });
      if (!link) throw new Error(`No link to ${screenName}`);
      await user.click(link);
    }

    expect(browser.requests).toBe(0);
  });

  it('does without them in a browser that has none', async () => {
    const errors = vi.spyOn(console, 'error');
    await openApp('/', netflix);
    await findBanner();
    await settle();

    expect(errors).not.toHaveBeenCalled();
    expect((await getSettings()).notifiedKeys).toEqual([]);
  });

  it('sends what is due as soon as notifications are turned on in the settings', async () => {
    const user = userEvent.setup();
    const browser = stubNotifications('default', { answer: 'granted' });
    await openApp('/settings', netflix);
    await findBanner();
    expect(browser.shown).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Turn on notifications' }));

    await waitFor(() => expect(browser.shown).toHaveLength(1));
    expect(browser.shown[0]?.title).toBe('Netflix renews in 3 days');
    expect(browser.requests).toBe(1);
    expect(screen.getByText('Notifications are on.')).toBeInTheDocument();
  });

  it('starts sending when permission is given in the browser’s own settings', async () => {
    const browser = stubNotifications('denied');
    await openApp('/', netflix);
    await findBanner();
    await settle();
    expect(browser.shown).toEqual([]);

    // The person unblocks the site in the browser and comes back to the tab.
    browser.setPermission('granted');
    fireEvent(document, new Event('visibilitychange'));

    await waitFor(() => expect(browser.shown).toHaveLength(1));
  });

  it('goes through the service worker when one is running', async () => {
    const browser = stubNotifications('granted');
    const worker = stubServiceWorker({ active: true });
    await openApp('/', netflix);

    await waitFor(() => expect(worker.shown).toHaveLength(1));
    expect(worker.shown[0]).toMatchObject({ title: 'Netflix renews in 3 days' });
    expect(browser.shown).toEqual([]);
  });

  it('is sent by only one of two copies of the app that open at the same moment', async () => {
    const browser = stubNotifications('granted');
    await db.subscriptions.bulkAdd([netflix, spotify]);

    const first = renderApp('/');
    const second = renderApp('/calendar');
    await waitFor(() => expect(browser.shown.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(browser.shown).toHaveLength(1);
    first.unmount();
    second.unmount();
  });

  it('keeps the banner and does not try again when the notification cannot be shown', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const browser = stubNotifications('granted');
    stubServiceWorker({ active: true });
    // Permission is taken away between the check and the notification.
    const original = browser.setPermission.bind(browser);
    const getRegistration = navigator.serviceWorker.getRegistration.bind(navigator.serviceWorker);
    vi.spyOn(navigator.serviceWorker, 'getRegistration').mockImplementation(async () => {
      original('denied');
      return getRegistration();
    });
    await openApp('/', netflix);

    await waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
    expect(logged).toHaveBeenCalledWith(
      'Could not show a notification for the coming charges',
      expect.any(TypeError),
    );
    expect(await findBanner()).toHaveTextContent('Netflix renews in 3 days');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
