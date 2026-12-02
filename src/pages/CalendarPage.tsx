import { useId, useMemo } from 'react';
import { Link } from 'react-router';
import { CalendarExport } from '../components/CalendarExport';
import { DayDetails } from '../components/DayDetails';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons';
import { MonthGrid } from '../components/MonthGrid';
import { Page } from '../components/Page';
import { useShellContext } from '../components/shellContext';
import { ErrorMessage, LoadingMessage } from '../components/StateMessages';
import {
  cardClass,
  linkClass,
  mutedTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/styles';
import { useSettings } from '../hooks/useSettings';
import { useSubscriptions } from '../hooks/useSubscriptions';
import { useToday } from '../hooks/useToday';
import {
  buildCalendarMonth,
  firstDayOfWeek,
  MAX_MONTHS_AHEAD,
  monthOf,
  monthsBetween,
  shiftMonth,
  weekdayNames,
} from '../lib/calendar';
import { formatMonth } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { Settings, Subscription } from '../lib/schemas';
import { sortSubscriptions } from '../lib/subscriptionList';
import { totalCharges } from '../lib/upcoming';

const listFormat = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/**
 * A button that cannot be used right now says so with `aria-disabled` instead of being
 * switched off: it keeps the keyboard focus when a press on it makes it unavailable, as
 * "Today" does to itself.
 */
const unavailableClass = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-40';
const monthButtonClass = `flex size-11 items-center justify-center rounded-lg border border-slate-500 bg-white text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 ${unavailableClass}`;

interface MonthCalendarProps {
  subscriptions: readonly Subscription[];
  settings: Settings;
}

/** The calendar itself: the month on show, the day picked in it, and the export. */
function MonthCalendar({ subscriptions, settings }: MonthCalendarProps) {
  const today = useToday();
  const { calendarView, setCalendarView } = useShellContext();
  const monthHeadingId = useId();
  const detailsId = useId();

  // The calendar looks ahead: it never shows a month before the current one, also not when
  // the month on show has slipped into the past because the app was left open.
  const currentMonth = monthOf(today);
  const month =
    calendarView.month !== null && calendarView.month > currentMonth
      ? calendarView.month
      : currentMonth;
  const isCurrentMonth = month === currentMonth;
  const canGoForward = monthsBetween(currentMonth, month) < MAX_MONTHS_AHEAD;

  const weekStartsOn = useMemo(() => firstDayOfWeek(), []);
  const weekdays = useMemo(() => weekdayNames(weekStartsOn), [weekStartsOn]);
  const calendar = useMemo(
    () => buildCalendarMonth(subscriptions, month, today, weekStartsOn),
    [subscriptions, month, today, weekStartsOn],
  );

  // The day picked by hand if it is on show and has charges, or else the next day that has.
  const chargeDays = calendar.weeks
    .flat()
    .flatMap((day) => (day !== null && day.charges.length > 0 ? [day] : []));
  const selectedDay =
    chargeDays.find((day) => day.date === calendarView.selectedDate) ?? chargeDays[0] ?? null;

  const monthName = formatMonth(month);
  const monthTotal = totalCharges(calendar.charges, settings);
  const exportable = useMemo(
    () =>
      sortSubscriptions(
        subscriptions.filter(({ status }) => status === 'active'),
        'name',
        settings,
      ),
    [subscriptions, settings],
  );

  const showMonth = (next: string | null) => setCalendarView({ month: next, selectedDate: null });

  return (
    <div className="@container">
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_18rem] @4xl:items-start">
        <section aria-labelledby={monthHeadingId} className={`${cardClass} p-2 pt-4 md:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2 md:px-0">
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Previous month"
                aria-disabled={isCurrentMonth}
                onClick={isCurrentMonth ? undefined : () => showMonth(shiftMonth(month, -1))}
                className={monthButtonClass}
              >
                <ChevronLeftIcon className="size-5" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                aria-disabled={!canGoForward}
                onClick={canGoForward ? () => showMonth(shiftMonth(month, 1)) : undefined}
                className={monthButtonClass}
              >
                <ChevronRightIcon className="size-5" />
              </button>
            </div>
            {/* Announced when it changes, so that a press on "Next month" says where it led. */}
            <h2
              id={monthHeadingId}
              aria-live="polite"
              // On a narrow screen the name gets a line to itself, above the buttons.
              className="order-first basis-full text-lg font-semibold @md:order-none @md:flex-1 @md:basis-auto"
            >
              {monthName}
            </h2>
            <button
              type="button"
              aria-disabled={isCurrentMonth}
              onClick={isCurrentMonth ? undefined : () => showMonth(null)}
              className={`${secondaryButtonClass} ${unavailableClass}`}
            >
              Today
            </button>
          </div>

          <p className={`mt-2 px-2 text-sm md:px-0 ${mutedTextClass}`}>
            {calendar.charges.length === 0 ? (
              isCurrentMonth ? (
                'No more charges this month'
              ) : (
                'No charges this month'
              )
            ) : (
              <>
                {calendar.charges.length === 1 ? '1 charge' : `${calendar.charges.length} charges`}
                {isCurrentMonth ? ' still to come' : null}
                {' · '}
                <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {formatMoney(monthTotal.totalCents, settings.baseCurrency)}
                </span>
                {monthTotal.missingRates.length > 0
                  ? `, not counting charges in ${listFormat.format(monthTotal.missingRates)}`
                  : null}
              </>
            )}
          </p>

          <div className="mt-3">
            <MonthGrid
              calendar={calendar}
              weekdays={weekdays}
              caption={`Charges in ${monthName}`}
              selectedDate={selectedDay?.date ?? null}
              onSelect={(date) => setCalendarView({ month, selectedDate: date })}
              detailsId={detailsId}
              settings={settings}
            />
          </div>

          {isCurrentMonth ? (
            <p className={`mt-3 px-2 text-sm md:px-0 ${mutedTextClass}`}>
              The calendar shows the charges still to come, so it starts today.
            </p>
          ) : null}
        </section>

        <div className="space-y-6">
          <DayDetails
            id={detailsId}
            day={selectedDay}
            emptyMessage={
              isCurrentMonth
                ? `No more charges are due in ${monthName}.`
                : `No charges are due in ${monthName}.`
            }
            today={today}
            settings={settings}
          />
          <CalendarExport
            subscriptions={exportable}
            reminderDaysBefore={settings.reminderDaysBefore}
            today={today}
          />
        </div>
      </div>
    </div>
  );
}

export function CalendarPage() {
  const subscriptions = useSubscriptions();
  const settings = useSettings();

  function renderContent() {
    if (subscriptions.status === 'error' || settings.status === 'error') {
      return (
        <ErrorMessage>
          Could not read your subscriptions from this browser. Reload the page to try again.
        </ErrorMessage>
      );
    }
    if (subscriptions.status === 'loading' || settings.status === 'loading') {
      return <LoadingMessage>Loading your calendar…</LoadingMessage>;
    }

    if (subscriptions.data.length === 0) {
      return (
        <section
          aria-label="No subscriptions yet"
          className={`${cardClass} border-dashed p-6 text-center md:p-10`}
        >
          <h2 className="text-base font-semibold">No subscriptions yet</h2>
          <p className={`mx-auto mt-1 max-w-md text-sm ${mutedTextClass}`}>
            Add what you pay for regularly and the calendar shows the day of every charge. You can
            also take the charges along to your own calendar app.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link to="/subscriptions/new" className={primaryButtonClass}>
              Add your first subscription
            </Link>
            <Link to="/welcome" className={secondaryButtonClass}>
              Try it with demo data
            </Link>
          </div>
        </section>
      );
    }

    if (subscriptions.data.every(({ status }) => status !== 'active')) {
      return (
        <section
          aria-label="Nothing is active"
          className={`${cardClass} border-dashed p-6 text-center md:p-10`}
        >
          <h2 className="text-base font-semibold">Nothing is active</h2>
          <p className={`mx-auto mt-1 max-w-md text-sm ${mutedTextClass}`}>
            A paused or cancelled subscription has no charges to put on the calendar. Resume one
            from the{' '}
            <Link to="/subscriptions" className={linkClass}>
              list of subscriptions
            </Link>{' '}
            and its charges appear here.
          </p>
        </section>
      );
    }

    return <MonthCalendar subscriptions={subscriptions.data} settings={settings.data} />;
  }

  return (
    <Page title="Calendar" description="Every charge still to come, day by day.">
      {renderContent()}
    </Page>
  );
}
