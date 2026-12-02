import { useId, useState, type FormEvent } from 'react';
import type { IsoDate } from '../lib/dates';
import { downloadTextFile } from '../lib/download';
import { buildIcs, icsFileName } from '../lib/ics';
import type { Subscription } from '../lib/schemas';
import { Field } from './Field';
import { DownloadIcon } from './icons';
import { ErrorMessage, SuccessMessage } from './StateMessages';
import { cardClass, inputClass, mutedTextClass, primaryButtonClass } from './styles';

const ICS_MIME_TYPE = 'text/calendar;charset=utf-8';

/** When the calendar app's reminder comes, in words that follow "with a reminder". */
function reminderTiming(daysBefore: number): string {
  if (daysBefore === 0) return 'on the day itself';
  return daysBefore === 1 ? 'the day before' : `${daysBefore} days before`;
}

type Outcome = { tone: 'success' | 'error'; text: string } | null;

interface CalendarExportProps {
  /** The subscriptions that can be exported, in the order to offer them: the active ones, A to Z. */
  subscriptions: readonly Subscription[];
  /** How many days ahead of a charge the calendar app should remind. */
  reminderDaysBefore: number;
  today: IsoDate;
}

/**
 * Downloads the charges as a calendar file (.ics) for the reader's own calendar app: all
 * active subscriptions in one file, or a single one of them.
 */
export function CalendarExport({ subscriptions, reminderDaysBefore, today }: CalendarExportProps) {
  const headingId = useId();
  const [choice, setChoice] = useState('');
  const [outcome, setOutcome] = useState<Outcome>(null);

  // The one picked can be paused or deleted while this is on screen: then it is "all" again.
  const one = subscriptions.find(({ id }) => id === choice);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const chosen = one === undefined ? subscriptions : [one];
    const fileName = icsFileName(one);
    try {
      const file = buildIcs(chosen, {
        today,
        reminderDaysBefore,
        now: new Date(),
        calendarName: one === undefined ? 'Renewly' : `Renewly: ${one.name}`,
      });
      downloadTextFile(fileName, file, ICS_MIME_TYPE);
      const what =
        one !== undefined
          ? one.name
          : chosen.length === 1
            ? 'your subscription'
            : `all ${chosen.length} subscriptions`;
      setOutcome({
        tone: 'success',
        text: `${fileName} is on its way to your downloads. Open it to add ${what} to your calendar.`,
      });
    } catch {
      setOutcome({ tone: 'error', text: 'Could not make the calendar file. Try again.' });
    }
  }

  return (
    <section aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
      <h2 id={headingId} className="text-lg font-semibold">
        Add to your calendar
      </h2>
      <p className={`mt-1 text-sm ${mutedTextClass}`}>
        Download a calendar file (.ics) for Google Calendar, Apple Calendar, Outlook or any other
        calendar app. Each subscription becomes an event that repeats with its charges, with a
        reminder {reminderTiming(reminderDaysBefore)}, at 9 in the morning.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <Field label="Subscriptions to export">
          {(control) => (
            <select
              {...control}
              value={one?.id ?? ''}
              onChange={(event) => {
                setChoice(event.target.value);
                setOutcome(null);
              }}
              className={inputClass}
            >
              <option value="">All active ({subscriptions.length})</option>
              {subscriptions.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <button type="submit" className={`${primaryButtonClass} w-full`}>
          <DownloadIcon className="size-4" />
          Download calendar file
        </button>
      </form>

      {/* Always in the page, so that screen readers announce the message when it appears. */}
      <div role="status">
        {outcome?.tone === 'success' ? (
          <div className="mt-4">
            <SuccessMessage>{outcome.text}</SuccessMessage>
          </div>
        ) : null}
      </div>
      {outcome?.tone === 'error' ? (
        <div className="mt-4">
          <ErrorMessage>{outcome.text}</ErrorMessage>
        </div>
      ) : null}
    </section>
  );
}
