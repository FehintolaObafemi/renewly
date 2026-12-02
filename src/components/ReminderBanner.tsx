import { Link, useMatch } from 'react-router';
import type { IsoDate } from '../lib/dates';
import { describeReminders } from '../lib/reminders';
import type { Charge } from '../lib/upcoming';
import { BellIcon, CloseIcon } from './icons';
import { linkClass } from './styles';

interface ReminderBannerProps {
  /** The charges to remind about, soonest first. With none, nothing is shown. */
  charges: readonly Charge[];
  today: IsoDate;
  onDismiss: () => void;
}

/**
 * The reminder inside the app: a strip above every screen that names the charges that are
 * only a few days away. It works without any permission, unlike a notification, and stays
 * until it is dismissed.
 */
export function ReminderBanner({ charges, today, onDismiss }: ReminderBannerProps) {
  // On the calendar itself, a link to the calendar would lead nowhere.
  const onCalendar = useMatch('/calendar') !== null;
  if (charges.length === 0) return null;
  const { title, lines, more } = describeReminders(charges, today);

  return (
    <section aria-label="Coming up" className="mx-auto w-full max-w-5xl px-4 pt-4 md:px-10 md:pt-8">
      <div className="flex items-start gap-3 rounded-2xl border border-teal-700 bg-teal-50 py-3 pr-2 pl-4 text-sm dark:border-teal-400 dark:bg-teal-950">
        <BellIcon className="mt-0.5 size-5 shrink-0 text-teal-800 dark:text-teal-300" />
        <div className="min-w-0 flex-1 py-0.5">
          <p className="font-semibold break-words">{title}</p>
          <ul className="break-words">
            {lines.map((line, index) => (
              // The same subscription can be due twice, so a line is not a key on its own.
              <li key={`${index} ${line}`}>{line}</li>
            ))}
            {more > 0 ? <li>and {more} more</li> : null}
          </ul>
          {onCalendar ? null : (
            <p className="mt-1">
              <Link to="/calendar" className={linkClass}>
                See the calendar
              </Link>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss the reminder"
          className="-my-1 flex size-11 shrink-0 items-center justify-center rounded-full text-teal-900 transition-colors hover:bg-teal-100 dark:text-teal-100 dark:hover:bg-teal-900"
        >
          <CloseIcon className="size-5" />
        </button>
      </div>
    </section>
  );
}
