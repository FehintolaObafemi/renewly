import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { DashboardSummary } from '../lib/dashboard';
import { daysBetween, formatRelativeDay, formatShortDate, type IsoDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { CurrencySettings } from '../lib/normalize';
import { chargeInBase, type Charge } from '../lib/upcoming';
import { cardClass, linkClass, mutedTextClass } from './styles';

/** How many charges are listed before the rest is folded away behind "Show all". */
const VISIBLE_CHARGES = 8;

const listFormat = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

interface ChargeRowProps {
  charge: Charge;
  today: IsoDate;
  settings: CurrencySettings;
}

function ChargeRow({ charge, today, settings }: ChargeRowProps) {
  const baseCents = chargeInBase(charge, settings);
  const isForeign = charge.currency !== settings.baseCurrency;

  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <Link
          to={`/subscriptions/${charge.subscriptionId}`}
          className="rounded-sm font-medium break-words underline-offset-4 hover:underline"
        >
          {charge.name}
        </Link>
        <p className={`text-sm ${mutedTextClass}`}>
          <time dateTime={charge.date}>{formatShortDate(charge.date)}</time>
          {' · '}
          {formatRelativeDay(daysBetween(today, charge.date))}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-medium tabular-nums">
          {formatMoney(charge.amountCents, charge.currency)}
        </p>
        {isForeign ? (
          <p className={`text-sm tabular-nums ${mutedTextClass}`}>
            {baseCents === null
              ? 'not in the total'
              : `about ${formatMoney(baseCents, settings.baseCurrency)}`}
          </p>
        ) : null}
      </div>
    </li>
  );
}

interface UpcomingChargesProps {
  upcoming: DashboardSummary['upcoming'];
  today: IsoDate;
  settings: CurrencySettings;
}

/** Every charge due in the coming days, soonest first, with what they come to in total. */
export function UpcomingCharges({ upcoming, today, settings }: UpcomingChargesProps) {
  const headingId = useId();
  const listId = useId();
  const [showAll, setShowAll] = useState(false);

  const { charges, days, totalCents, missingRates } = upcoming;
  const canFold = charges.length > VISIBLE_CHARGES;
  const shown = canFold && !showAll ? charges.slice(0, VISIBLE_CHARGES) : charges;

  return (
    <section aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={headingId} className="text-lg font-semibold">
            Next {days} days
          </h2>
          <p className={`text-sm ${mutedTextClass}`}>
            {charges.length === 1 ? '1 charge' : `${charges.length} charges`}
          </p>
        </div>
        <p className="shrink-0 text-right">
          <span className={`block text-sm ${mutedTextClass}`}>Total</span>
          <strong className="block text-xl font-semibold tabular-nums">
            {formatMoney(totalCents, settings.baseCurrency)}
          </strong>
        </p>
      </div>

      {missingRates.length > 0 ? (
        <p className={`mt-2 text-sm ${mutedTextClass}`}>
          The total leaves out charges in {listFormat.format(missingRates)}: there is no exchange
          rate for {missingRates.length === 1 ? 'that currency' : 'those currencies'} yet.
        </p>
      ) : null}

      {charges.length === 0 ? (
        <p className={`mt-4 ${mutedTextClass}`}>Nothing is due in the next {days} days.</p>
      ) : (
        <ul
          id={listId}
          aria-label={`Charges in the next ${days} days`}
          className="mt-3 divide-y divide-slate-200 dark:divide-slate-800"
        >
          {shown.map((charge) => (
            <ChargeRow
              key={`${charge.subscriptionId} ${charge.date}`}
              charge={charge}
              today={today}
              settings={settings}
            />
          ))}
        </ul>
      )}

      {canFold ? (
        <button
          type="button"
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => setShowAll(!showAll)}
          className={`mt-2 min-h-11 ${linkClass}`}
        >
          {showAll ? 'Show fewer' : `Show all ${charges.length} charges`}
        </button>
      ) : null}
    </section>
  );
}
