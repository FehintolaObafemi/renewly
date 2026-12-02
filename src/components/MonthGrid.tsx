import type { CalendarDay, CalendarMonth, WeekdayName } from '../lib/calendar';
import { cx } from '../lib/classNames';
import { formatLongDate, type IsoDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { CurrencySettings } from '../lib/normalize';
import { totalCharges } from '../lib/upcoming';
import { CATEGORY_COLORS } from './chartColors';
import { mutedTextClass } from './styles';

/** How many charges a day has room for: as names on a wide screen, as dots on a narrow one. */
const NAMES_PER_DAY = 3;
const DOTS_PER_DAY = 3;

const listFormat = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/** What a screen reader says for a day with charges: the date, how many, how much, and which. */
function describeDay(day: CalendarDay, settings: CurrencySettings): string {
  const { totalCents, missingRates } = totalCharges(day.charges, settings);
  const count = day.charges.length === 1 ? '1 charge' : `${day.charges.length} charges`;
  // A total that leaves charges out would mislead, so it is only said when it is complete.
  const total =
    missingRates.length === 0 ? `, ${formatMoney(totalCents, settings.baseCurrency)}` : '';
  const names = listFormat.format(day.charges.map(({ name }) => name));
  return `${day.isToday ? 'Today, ' : ''}${formatLongDate(day.date)}: ${count}${total}. ${names}`;
}

/** The number of the day. Today's sits in a filled circle. */
function DayNumber({ day }: { day: CalendarDay }) {
  return (
    <span
      className={cx(
        'flex size-6 items-center justify-center rounded-full text-sm tabular-nums',
        day.isToday && 'bg-teal-700 font-semibold text-white dark:bg-teal-400 dark:text-slate-950',
        day.isPast && mutedTextClass,
      )}
    >
      {day.dayOfMonth}
    </span>
  );
}

/** The charges of a day, drawn small: names where there is room for them, dots where not. */
function DayCharges({ day }: { day: CalendarDay }) {
  const { charges } = day;
  // When they do not all fit, the last line is needed to say how many are missing.
  const named = charges.length > NAMES_PER_DAY ? charges.slice(0, NAMES_PER_DAY - 1) : charges;
  return (
    <>
      <span className="mt-1 flex items-center gap-0.5 px-0.5 @2xl:hidden">
        {charges.slice(0, DOTS_PER_DAY).map((charge) => (
          <span
            key={charge.subscriptionId}
            className="size-2 rounded-full"
            style={{ backgroundColor: CATEGORY_COLORS[charge.category] }}
          />
        ))}
        {charges.length > DOTS_PER_DAY ? (
          <span className="text-[0.625rem] leading-none font-medium">
            +{charges.length - DOTS_PER_DAY}
          </span>
        ) : null}
      </span>
      <span className="mt-1 hidden w-full min-w-0 flex-col gap-0.5 text-[0.6875rem] leading-[0.875rem] @2xl:flex">
        {named.map((charge) => (
          <span
            key={charge.subscriptionId}
            // A day with a single charge has room to write its name out over three lines.
            className={cx('border-l-2 pl-1', named.length === 1 ? 'line-clamp-3' : 'truncate')}
            style={{ borderColor: CATEGORY_COLORS[charge.category] }}
          >
            {charge.name}
          </span>
        ))}
        {charges.length > named.length ? (
          <span className={`pl-1.5 ${mutedTextClass}`}>+{charges.length - named.length} more</span>
        ) : null}
      </span>
    </>
  );
}

const dayBoxClass =
  'flex h-14 w-full flex-col items-start rounded-lg border border-slate-200 p-1 text-left @2xl:h-24 @2xl:p-1.5 dark:border-slate-800';

interface MonthGridProps {
  calendar: CalendarMonth;
  /** The names of the days of the week, in the order the weeks of `calendar` are laid out. */
  weekdays: readonly WeekdayName[];
  /** A name for the grid, for screen readers: the month it shows. */
  caption: string;
  /** The day whose charges are listed next to the grid, if any. */
  selectedDate: IsoDate | null;
  onSelect: (date: IsoDate) => void;
  /** The id of the element that lists the selected day's charges. */
  detailsId: string;
  settings: CurrencySettings;
}

/**
 * A month as a calendar: a table with a column per day of the week. A day that has charges
 * is a button that picks it; the other days are plain numbers, so the keyboard only stops
 * where there is something to see.
 *
 * It adapts to the room it is given, not to the screen: wide enough, and the days name
 * their charges; otherwise they show a dot per charge. Put it inside an `@container`.
 */
export function MonthGrid({
  calendar,
  weekdays,
  caption,
  selectedDate,
  onSelect,
  detailsId,
  settings,
}: MonthGridProps) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0.5 @2xl:border-spacing-1">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {weekdays.map(({ short, long }) => (
            <th key={long} scope="col" className={`pb-1 text-xs font-medium ${mutedTextClass}`}>
              <span aria-hidden="true">{short}</span>
              <span className="sr-only">{long}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {calendar.weeks.map((week, weekIndex) => (
          <tr key={week.find((day) => day !== null)?.date ?? weekIndex}>
            {week.map((day, dayIndex) =>
              day === null ? (
                <td key={`blank-${dayIndex}`} />
              ) : (
                <td key={day.date} className="p-0" aria-current={day.isToday ? 'date' : undefined}>
                  {day.charges.length > 0 ? (
                    <button
                      type="button"
                      aria-pressed={day.date === selectedDate}
                      aria-controls={detailsId}
                      onClick={() => onSelect(day.date)}
                      className={cx(
                        dayBoxClass,
                        'bg-white transition-colors hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800',
                        'aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:ring-1 aria-pressed:ring-teal-700 dark:aria-pressed:border-teal-400 dark:aria-pressed:bg-teal-950 dark:aria-pressed:ring-teal-400',
                      )}
                    >
                      <span className="sr-only">{describeDay(day, settings)}</span>
                      <span aria-hidden="true" className="flex w-full min-w-0 flex-col">
                        <DayNumber day={day} />
                        <DayCharges day={day} />
                      </span>
                    </button>
                  ) : (
                    <div className={cx(dayBoxClass, day.isPast && 'border-dashed')}>
                      {day.isToday ? <span className="sr-only">Today, </span> : null}
                      <DayNumber day={day} />
                    </div>
                  )}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
