import { todayIso, type IsoDate } from './dates';
import { rollForward } from './rollForward';
import type { Status, Subscription, SubscriptionDraft } from './schemas';

/**
 * An active subscription never keeps a next charge date in the past: it is moved on by whole
 * cycles to the first charge that is today or later. Paused and cancelled subscriptions are
 * left alone, since nothing is being charged. Returns the same object when nothing changes.
 */
export function keepChargeDateCurrent(subscription: Subscription, today: IsoDate): Subscription {
  if (subscription.status !== 'active') return subscription;
  const nextChargeDate = rollForward(subscription, today);
  if (nextChargeDate === subscription.nextChargeDate) return subscription;
  return { ...subscription, nextChargeDate };
}

/** A brand-new subscription from what was typed into the form. */
export function createSubscription(draft: SubscriptionDraft, id: string, now: Date): Subscription {
  const timestamp = now.toISOString();
  return keepChargeDateCurrent(
    { ...draft, id, priceHistory: [], createdAt: timestamp, updatedAt: timestamp },
    todayIso(now),
  );
}

/**
 * An existing subscription after an edit. Everything the form holds is replaced by the
 * draft. If the amount changed, the old price is added to the price history, dated today.
 */
export function applySubscriptionEdit(
  existing: Subscription,
  draft: SubscriptionDraft,
  now: Date,
): Subscription {
  const today = todayIso(now);
  const priceHistory =
    draft.amountCents === existing.amountCents
      ? existing.priceHistory
      : [...existing.priceHistory, { date: today, amountCents: existing.amountCents }];
  return keepChargeDateCurrent(
    {
      ...draft,
      id: existing.id,
      priceHistory,
      createdAt: existing.createdAt,
      updatedAt: now.toISOString(),
    },
    today,
  );
}

/**
 * An existing subscription after it is paused, cancelled or made active again. Returns the
 * same object when it already has that status.
 */
export function applyStatus(existing: Subscription, status: Status, now: Date): Subscription {
  if (existing.status === status) return existing;
  return keepChargeDateCurrent(
    { ...existing, status, updatedAt: now.toISOString() },
    todayIso(now),
  );
}
