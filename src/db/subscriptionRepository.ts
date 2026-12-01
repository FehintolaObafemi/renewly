import { todayIso, type IsoDate } from '../lib/dates';
import { buildDemoSubscriptions } from '../lib/demoData';
import { newId } from '../lib/ids';
import {
  subscriptionDraftSchema,
  subscriptionSchema,
  type Status,
  type Subscription,
  type SubscriptionDraft,
} from '../lib/schemas';
import {
  applyStatus,
  applySubscriptionEdit,
  createSubscription,
  keepChargeDateCurrent,
} from '../lib/subscriptionEdits';
import { db } from './db';
import { getSettings } from './settingsRepository';

/** Thrown when a subscription is edited or changed after it has been deleted. */
export class SubscriptionNotFoundError extends Error {
  constructor(id: string) {
    super(`There is no subscription with the id "${id}"`);
    this.name = 'SubscriptionNotFoundError';
  }
}

/** Every subscription, in no particular order. */
export function listSubscriptions(): Promise<Subscription[]> {
  return db.subscriptions.toArray();
}

export function getSubscription(id: string): Promise<Subscription | undefined> {
  return db.subscriptions.get(id);
}

/**
 * Saves a new subscription and returns it as stored. Everything that reaches the database
 * goes through `subscriptionSchema` first; invalid data throws a ZodError and saves nothing.
 */
export async function addSubscription(
  draft: SubscriptionDraft,
  now: Date = new Date(),
): Promise<Subscription> {
  const subscription = subscriptionSchema.parse(
    createSubscription(subscriptionDraftSchema.parse(draft), newId(), now),
  );
  await db.subscriptions.add(subscription);
  return subscription;
}

/** Reads a subscription, changes it and writes it back as one step, so no edit is lost. */
function change(
  id: string,
  apply: (existing: Subscription) => Subscription,
): Promise<Subscription> {
  return db.transaction('rw', db.subscriptions, async () => {
    const existing = await db.subscriptions.get(id);
    if (!existing) throw new SubscriptionNotFoundError(id);
    const updated = subscriptionSchema.parse(apply(existing));
    await db.subscriptions.put(updated);
    return updated;
  });
}

/**
 * Replaces the editable fields of a subscription. When the amount changes, the old price is
 * added to its price history. Throws SubscriptionNotFoundError if it has been deleted.
 */
export async function updateSubscription(
  id: string,
  draft: SubscriptionDraft,
  now: Date = new Date(),
): Promise<Subscription> {
  const checked = subscriptionDraftSchema.parse(draft);
  return change(id, (existing) => applySubscriptionEdit(existing, checked, now));
}

/** Pauses, cancels or reactivates a subscription. */
export function setSubscriptionStatus(
  id: string,
  status: Status,
  now: Date = new Date(),
): Promise<Subscription> {
  return change(id, (existing) => applyStatus(existing, status, now));
}

/** Deletes a subscription for good. Deleting one that is already gone is not an error. */
export function deleteSubscription(id: string): Promise<void> {
  return db.subscriptions.delete(id);
}

/**
 * Moves every active subscription whose next charge date has passed on to its next charge.
 * Run when the app opens and when the day changes. Returns how many were moved.
 *
 * This is the app keeping its own data current, not the user editing, so `updatedAt` is
 * left alone.
 */
export function rollForwardSubscriptions(today: IsoDate = todayIso()): Promise<number> {
  return db.transaction('rw', db.subscriptions, async () => {
    const overdue = await db.subscriptions.where('nextChargeDate').below(today).toArray();
    let moved = 0;
    for (const subscription of overdue) {
      try {
        const current = keepChargeDateCurrent(subscription, today);
        if (current !== subscription) {
          await db.subscriptions.update(subscription.id, {
            nextChargeDate: current.nextChargeDate,
          });
          moved += 1;
        }
      } catch (error) {
        // One record that cannot be worked out must not stop all the others being updated.
        console.warn(`Could not move "${subscription.name}" on to its next charge`, error);
      }
    }
    return moved;
  });
}

/**
 * Adds the 15 demo subscriptions, priced in the base currency and dated from today. They
 * have fixed ids, so loading them again puts them back as new instead of duplicating them,
 * and never touches subscriptions the user added. Returns how many were loaded.
 */
export async function loadDemoData(now: Date = new Date()): Promise<number> {
  const { baseCurrency } = await getSettings();
  const demo = buildDemoSubscriptions(todayIso(now), baseCurrency, now);
  await db.subscriptions.bulkPut(demo);
  return demo.length;
}
