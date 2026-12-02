import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  notificationStatus,
  requestNotificationPermission,
  showNotification,
} from './notifications';
import { stubNotifications, stubServiceWorker } from '../test/notifications';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('notificationStatus', () => {
  it('says so when the browser has no notifications', () => {
    // jsdom has none, like an iPhone browser outside an installed app.
    expect(notificationStatus()).toBe('unsupported');
  });

  it.each(['default', 'granted', 'denied'] as const)(
    'reports "%s" as the browser does',
    (state) => {
      stubNotifications(state);
      expect(notificationStatus()).toBe(state);
    },
  );
});

describe('requestNotificationPermission', () => {
  it('asks, and reports that permission was given', async () => {
    const browser = stubNotifications('default', { answer: 'granted' });

    expect(await requestNotificationPermission()).toBe('granted');
    expect(browser.requests).toBe(1);
  });

  it('reports that permission was refused', async () => {
    stubNotifications('default', { answer: 'denied' });
    expect(await requestNotificationPermission()).toBe('denied');
  });

  it('reports that nothing was decided when the question is closed without an answer', async () => {
    stubNotifications('default', { answer: 'default' });
    expect(await requestNotificationPermission()).toBe('default');
  });

  it('understands the old way of answering, through a callback', async () => {
    const browser = stubNotifications('default', { answer: 'granted', style: 'callback' });

    expect(await requestNotificationPermission()).toBe('granted');
    expect(browser.requests).toBe(1);
  });

  it('reports what the browser says when the request itself fails', async () => {
    stubNotifications('denied', { style: 'rejects' });
    expect(await requestNotificationPermission()).toBe('denied');
  });

  it('does not ask a browser that has no notifications', async () => {
    expect(await requestNotificationPermission()).toBe('unsupported');
  });
});

describe('showNotification', () => {
  const content = { title: 'Netflix renews in 3 days', body: '$17.99 on Thu, Jun 19', tag: 'a' };
  /** The app's own icon, wherever the app is served from ("/renewly/" once deployed). */
  const APP_ICON = `${import.meta.env.BASE_URL}favicon.svg`;

  it('shows it from the page when there is no service worker', async () => {
    const browser = stubNotifications('granted');

    await showNotification(content);

    expect(browser.shown).toEqual([
      {
        title: 'Netflix renews in 3 days',
        body: '$17.99 on Thu, Jun 19',
        tag: 'a',
        icon: APP_ICON,
        lang: 'en',
      },
    ]);
  });

  it('brings the app to the front when a notification from the page is clicked', async () => {
    const browser = stubNotifications('granted');
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    await showNotification(content);

    browser.click(0);

    expect(focus).toHaveBeenCalledTimes(1);
    expect(browser.closed).toEqual([0]);
  });

  it('shows it through the service worker when one is running', async () => {
    const browser = stubNotifications('granted');
    const worker = stubServiceWorker({ active: true });

    await showNotification(content);

    expect(worker.shown).toEqual([
      {
        title: 'Netflix renews in 3 days',
        body: '$17.99 on Thu, Jun 19',
        tag: 'a',
        icon: APP_ICON,
        lang: 'en',
      },
    ]);
    expect(browser.shown).toEqual([]);
  });

  it('shows it from the page while the service worker is still being installed', async () => {
    const browser = stubNotifications('granted');
    const worker = stubServiceWorker({ active: false });

    await showNotification(content);

    expect(worker.shown).toEqual([]);
    expect(browser.shown).toHaveLength(1);
  });

  it('shows it from the page when no service worker is registered', async () => {
    const browser = stubNotifications('granted');
    stubServiceWorker({ registered: false });

    await showNotification(content);

    expect(browser.shown).toHaveLength(1);
  });

  it('shows it from the page when the service worker cannot be asked', async () => {
    const browser = stubNotifications('granted');
    stubServiceWorker({ fails: true });

    await showNotification(content);

    expect(browser.shown).toHaveLength(1);
  });

  it('rejects when the browser refuses to show it', async () => {
    stubNotifications('denied');
    await expect(showNotification(content)).rejects.toThrow(TypeError);
  });

  it('rejects when the service worker refuses to show it', async () => {
    stubNotifications('denied');
    stubServiceWorker({ active: true });

    await expect(showNotification(content)).rejects.toThrow(/permission/i);
  });
});
