import { vi } from 'vitest';

/** One notification as the fake browser was asked to show it. */
export interface ShownNotification {
  title: string;
  body: string | undefined;
  tag: string | undefined;
  icon: string | undefined;
  lang: string | undefined;
}

export interface FakeNotifications {
  /** Every notification shown from the page, oldest first. */
  shown: ShownNotification[];
  /** How many times permission was asked for. */
  requests: number;
  /** The positions in `shown` of the notifications that were closed. */
  closed: number[];
  /** Changes the permission, as a person does in the browser's settings. */
  setPermission(permission: NotificationPermission): void;
  /** Clicks the notification at this position in `shown`. */
  click(index: number): void;
}

interface FakeNotificationOptions {
  /** What the person answers when asked. Without it, the permission stays as it is. */
  answer?: NotificationPermission;
  /** How the browser delivers the answer: a promise (today), a callback (old Safari), or not at all. */
  style?: 'promise' | 'callback' | 'rejects';
}

function describe(title: string, options: NotificationOptions | undefined): ShownNotification {
  return {
    title,
    body: options?.body,
    tag: options?.tag,
    icon: options?.icon,
    lang: options?.lang,
  };
}

/**
 * jsdom has no `Notification`. This installs one for the current test that behaves like a
 * browser's: it refuses to show anything without permission and records what it shows.
 * `unstubGlobals` in the Vitest config removes it again afterwards.
 */
export function stubNotifications(
  permission: NotificationPermission,
  { answer, style = 'promise' }: FakeNotificationOptions = {},
): FakeNotifications {
  let current = permission;
  const instances: FakeNotification[] = [];
  const fake: FakeNotifications = {
    shown: [],
    requests: 0,
    closed: [],
    setPermission(next) {
      current = next;
    },
    click(index) {
      instances[index]?.onclick?.();
    },
  };

  class FakeNotification {
    onclick: (() => void) | null = null;
    readonly index: number;

    static get permission(): NotificationPermission {
      return current;
    }

    static requestPermission(
      callback?: (permission: NotificationPermission) => void,
    ): Promise<NotificationPermission> | undefined {
      fake.requests += 1;
      if (style === 'rejects') return Promise.reject(new Error('Not allowed in this frame'));
      if (answer !== undefined && current === 'default') current = answer;
      if (style === 'callback') {
        callback?.(current);
        return undefined;
      }
      return Promise.resolve(current);
    }

    constructor(title: string, options?: NotificationOptions) {
      if (current !== 'granted') {
        throw new TypeError('No notification permission has been granted for this origin.');
      }
      this.index = fake.shown.length;
      fake.shown.push(describe(title, options));
      instances.push(this);
    }

    close(): void {
      fake.closed.push(this.index);
    }
  }

  vi.stubGlobal('Notification', FakeNotification);
  return fake;
}

export interface FakeServiceWorker {
  /** Every notification shown through the service worker, oldest first. */
  shown: ShownNotification[];
}

interface FakeServiceWorkerOptions {
  /** False when the page has no service worker at all. */
  registered?: boolean;
  /** False while the service worker is still being installed. */
  active?: boolean;
  /** True when asking for the registration fails. */
  fails?: boolean;
}

/**
 * Gives `navigator` a service worker for the current test. Like the real one, it only
 * shows a notification when permission has been granted (see `stubNotifications`).
 */
export function stubServiceWorker({
  registered = true,
  active = true,
  fails = false,
}: FakeServiceWorkerOptions = {}): FakeServiceWorker {
  const fake: FakeServiceWorker = { shown: [] };
  const registration = {
    active: active ? {} : null,
    showNotification(title: string, options?: NotificationOptions): Promise<void> {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
        return Promise.reject(
          new TypeError('No notification permission has been granted for this origin.'),
        );
      }
      fake.shown.push(describe(title, options));
      return Promise.resolve();
    },
  };
  const container = {
    getRegistration: () =>
      fails
        ? Promise.reject(new Error('The service worker is unavailable'))
        : Promise.resolve(registered ? registration : undefined),
  };
  vi.stubGlobal(
    'navigator',
    Object.assign(Object.create(navigator) as Navigator, { serviceWorker: container }),
  );
  return fake;
}
