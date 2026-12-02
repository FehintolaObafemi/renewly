/**
 * The browser's notifications, wrapped so that the rest of the app need not know which
 * browsers have them, which want a service worker to show one, and which ask for
 * permission in the old way.
 */

/**
 * Whether this browser may show notifications for Renewly:
 * - `unsupported`: it cannot show notifications at all
 * - `default`: nobody has been asked yet
 * - `granted`: allowed
 * - `denied`: blocked, by the person or by the browser's own settings
 */
export type NotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';

/** Where notifications stand right now. Cheap to ask, and never prompts anyone. */
export function notificationStatus(): NotificationStatus {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/**
 * Asks for permission to show notifications and reports where things stand afterwards.
 * The browser only really asks the first time: once the answer is yes or no, this returns
 * it straight away. Call it from a click, never on page load: browsers ignore or punish
 * a request that nobody asked for.
 */
export async function requestNotificationPermission(): Promise<NotificationStatus> {
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    await new Promise<unknown>((resolve, reject) => {
      // Safari before version 15 takes a callback and returns nothing. Everyone else
      // returns a promise. Whichever answers first settles this.
      const answer: unknown = Notification.requestPermission(resolve);
      if (typeof (answer as PromiseLike<unknown> | undefined)?.then === 'function') {
        (answer as PromiseLike<unknown>).then(resolve, reject);
      }
    });
  } catch {
    // Some browsers refuse outright (inside a frame, for instance). What they now report
    // is the answer either way.
  }
  return notificationStatus();
}

/** The service worker that can show notifications for this page, if there is one running. */
async function activeServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  // Missing over plain http and in some private windows.
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.active ? registration : null;
  } catch {
    return null;
  }
}

/** What a notification says. */
export interface NotificationContent {
  title: string;
  body: string;
  /** Names the notification. A second one with the same tag replaces the first. */
  tag: string;
}

/**
 * Shows a notification. Permission must have been granted already.
 *
 * It goes through the service worker when one is running: Chrome on Android shows
 * notifications no other way, and a notification shown that way stays in the device's list
 * after the tab is closed. Without a service worker (during development, or over plain
 * http) the page shows it itself.
 *
 * Rejects when the browser refuses, for example because permission was never granted.
 */
export async function showNotification({ title, body, tag }: NotificationContent): Promise<void> {
  const options: NotificationOptions = {
    body,
    tag,
    lang: 'en',
    icon: `${import.meta.env.BASE_URL}favicon.svg`,
  };

  const registration = await activeServiceWorker();
  if (registration) {
    await registration.showNotification(title, options);
    return;
  }
  const notification = new Notification(title, options);
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}
