import { useId } from 'react';
import type { CalendarDay } from '../lib/calendar';
import { daysBetween, formatLongDate, formatRelativeDay, type IsoDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { CurrencySettings } from '../lib/normalize';
import { totalCharges } from '../lib/upcoming';
import { ChargeRow } from './ChargeRow';
import { cardClass, mutedTextClass } from './styles';

const listFormat = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

interface DayDetailsProps {
  /** The id the calendar's day buttons point to. */
  id: string;
  /** The day that is picked, which has charges, or null when the month has no such day. */
  day: CalendarDay | null;
  /** What to say when no day is picked, such as "Nothing is due in January 2027." */
  emptyMessage: string;
  today: IsoDate;
  settings: CurrencySettings;
}

/**
 * The charges of the day picked in the calendar: when it is, what is due and what that
 * comes to. Screen readers are told when another day is picked, since the day buttons are
 * elsewhere on the page.
 */
export function DayDetails({ id, day, emptyMessage, today, settings }: DayDetailsProps) {
  const headingId = useId();

  if (day === null) {
    return (
      <section id={id} aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
        <div aria-live="polite" aria-atomic="true">
          <h2 id={headingId} className="text-lg font-semibold">
            Nothing due
          </h2>
          <p className={`mt-1 ${mutedTextClass}`}>{emptyMessage}</p>
        </div>
      </section>
    );
  }

  const date = formatLongDate(day.date);
  const { totalCents, missingRates } = totalCharges(day.charges, settings);

  return (
    <section id={id} aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
      <div aria-live="polite" aria-atomic="true">
        <h2 id={headingId} className="text-lg font-semibold">
          {date}
        </h2>
        <p className={`text-sm ${mutedTextClass}`}>
          {formatRelativeDay(daysBetween(today, day.date))}
          {' · '}
          {day.charges.length === 1 ? '1 charge' : `${day.charges.length} charges`}
          {' · '}
          <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
            {formatMoney(totalCents, settings.baseCurrency)}
          </span>
        </p>
      </div>

      {missingRates.length > 0 ? (
        <p className={`mt-2 text-sm ${mutedTextClass}`}>
          The total leaves out charges in {listFormat.format(missingRates)}: there is no exchange
          rate for {missingRates.length === 1 ? 'that currency' : 'those currencies'} yet.
        </p>
      ) : null}

      <ul
        aria-label={`Charges on ${date}`}
        className="mt-2 divide-y divide-slate-200 dark:divide-slate-800"
      >
        {day.charges.map((charge) => (
          <ChargeRow key={charge.subscriptionId} charge={charge} settings={settings}>
            {charge.category}
          </ChargeRow>
        ))}
      </ul>
    </section>
  );
}
