import { Link } from 'react-router';
import { describeCycle } from '../lib/cycles';
import { daysBetween, formatDate, formatRelativeDay, type IsoDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { normalizeSubscription, type CurrencySettings } from '../lib/normalize';
import type { Status, Subscription } from '../lib/schemas';
import { StatusBadge } from './StatusBadge';
import { cardClass, mutedTextClass, rowActionClass } from './styles';

interface SubscriptionRowProps {
  subscription: Subscription;
  today: IsoDate;
  settings: CurrencySettings;
  onStatusChange: (subscription: Subscription, status: Status) => void;
  onDelete: (subscription: Subscription) => void;
}

/** One subscription in the list: what it is, what it costs, when it renews, and its actions. */
export function SubscriptionRow({
  subscription,
  today,
  settings,
  onStatusChange,
  onDelete,
}: SubscriptionRowProps) {
  const { id, name, status, category, paymentLabel, amountCents, currency, cycle } = subscription;
  const isActive = status === 'active';
  const resumeLabel = status === 'paused' ? 'Resume' : 'Reactivate';
  const { monthlyCents } = normalizeSubscription(subscription, settings);

  return (
    <li className={`${cardClass} p-4 md:p-5`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold">
            <span className="break-words">{name}</span>
            {isActive ? null : <StatusBadge status={status} />}
          </h2>
          <p className={`mt-0.5 text-sm ${mutedTextClass}`}>
            {category}
            {paymentLabel === '' ? null : ` · ${paymentLabel}`}
          </p>
        </div>

        <div className="shrink-0 sm:text-right">
          <p className="font-medium tabular-nums">
            {formatMoney(amountCents, currency)}{' '}
            <span className={`font-normal ${mutedTextClass}`}>
              {describeCycle(cycle, subscription.intervalDays)}
            </span>
          </p>
          {cycle === 'monthly' ? null : (
            <p className={`text-sm tabular-nums ${mutedTextClass}`}>
              about {formatMoney(monthlyCents, currency)} / month
            </p>
          )}
          <p className={`mt-0.5 text-sm ${mutedTextClass}`}>
            {isActive ? (
              <>
                Next charge{' '}
                <time dateTime={subscription.nextChargeDate}>
                  {formatDate(subscription.nextChargeDate)}
                </time>{' '}
                ({formatRelativeDay(daysBetween(today, subscription.nextChargeDate))})
              </>
            ) : (
              'No upcoming charge'
            )}
          </p>
        </div>
      </div>

      {/*
        Each action is named after its subscription for screen readers ("Pause Netflix"). The
        name always starts with the words on the button, so that what is seen is part of what
        is heard, and "click Pause" still works for someone using voice control.
      */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Link to={`/subscriptions/${id}`} aria-label={`Edit ${name}`} className={rowActionClass}>
          Edit
        </Link>

        {isActive ? (
          <button
            type="button"
            aria-label={`Pause ${name}`}
            onClick={() => onStatusChange(subscription, 'paused')}
            className={rowActionClass}
          >
            Pause
          </button>
        ) : (
          <button
            type="button"
            aria-label={`${resumeLabel} ${name}`}
            onClick={() => onStatusChange(subscription, 'active')}
            className={rowActionClass}
          >
            {resumeLabel}
          </button>
        )}

        {status === 'cancelled' ? null : (
          <button
            type="button"
            aria-label={`Mark cancelled: ${name}`}
            onClick={() => onStatusChange(subscription, 'cancelled')}
            className={rowActionClass}
          >
            Mark cancelled
          </button>
        )}

        <button
          type="button"
          aria-label={`Delete ${name}`}
          onClick={() => onDelete(subscription)}
          className={`${rowActionClass} text-red-800 dark:text-red-300`}
        >
          Delete
        </button>
      </div>
    </li>
  );
}
