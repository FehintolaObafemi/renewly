import { useEffect, useMemo } from 'react';
import { claimReminders } from '../db/settingsRepository';
import type { IsoDate } from '../lib/dates';
import { showNotification, type NotificationStatus } from '../lib/notifications';
import { describeReminders, dueReminders, reminderBody, reminderKey } from '../lib/reminders';
import type { Charge } from '../lib/upcoming';
import { useSettings } from './useSettings';
import { useSubscriptions } from './useSubscriptions';
import { useToday } from './useToday';

const NOTHING_DUE: Charge[] = [];

/**
 * Sends one notification for the charges nobody has been notified about yet. Each charge is
 * claimed in the database first, so a reminder is never sent twice: not on the next visit,
 * and not by a second tab that is open at the same time.
 */
async function notifyOnce(charges: readonly Charge[], today: IsoDate): Promise<void> {
  try {
    const claimed = new Set(await claimReminders(charges.map(reminderKey), today));
    const unseen = charges.filter((charge) => claimed.has(reminderKey(charge)));
    const [first] = unseen;
    if (first === undefined) return;
    const reminder = describeReminders(unseen, today);
    await showNotification({
      title: reminder.title,
      body: reminderBody(reminder),
      tag: reminderKey(first),
    });
  } catch (error) {
    // The reminder banner in the app shows the same charges, so nothing is lost.
    console.error('Could not show a notification for the coming charges', error);
  }
}

/** The charges to remind about, and the day they are counted from. */
export interface Reminders {
  /** Every charge within the reminder period, soonest first. Empty until the data is read. */
  charges: Charge[];
  today: IsoDate;
}

/**
 * The charges that are due within the settings' `reminderDaysBefore`, kept current as
 * subscriptions change and as days pass.
 *
 * When notifications are allowed, it also notifies about them: when the app opens, when
 * the day changes while it is open, and as soon as permission is given. A charge is only
 * ever notified once (see `notifiedKeys` in the settings).
 */
export function useReminders(notifications: NotificationStatus): Reminders {
  const subscriptions = useSubscriptions();
  const settings = useSettings();
  const today = useToday();

  const subscriptionList = subscriptions.status === 'ready' ? subscriptions.data : null;
  // Only this one setting is read, so that saving `notifiedKeys` does not start the work again.
  const reminderDays = settings.status === 'ready' ? settings.data.reminderDaysBefore : null;
  const charges = useMemo(
    () =>
      subscriptionList === null || reminderDays === null
        ? NOTHING_DUE
        : dueReminders(subscriptionList, reminderDays, today),
    [subscriptionList, reminderDays, today],
  );

  useEffect(() => {
    if (notifications === 'granted' && charges.length > 0) void notifyOnce(charges, today);
  }, [notifications, charges, today]);

  return useMemo(() => ({ charges, today }), [charges, today]);
}
