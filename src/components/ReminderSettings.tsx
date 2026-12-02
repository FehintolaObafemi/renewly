import { useId, useRef, useState } from 'react';
import { useSettings } from '../hooks/useSettings';
import type { NotificationStatus } from '../lib/notifications';
import { useShellContext } from './shellContext';
import { cardClass, mutedTextClass, primaryButtonClass } from './styles';

/** Which charges get a reminder, in words that follow "charges that are". */
function reminderReach(daysBefore: number): string {
  if (daysBefore === 0) return 'due today';
  return daysBefore === 1 ? 'due today or tomorrow' : `due in the next ${daysBefore} days`;
}

/** Where notifications stand, in a sentence. */
const STATUS_TEXT: Record<NotificationStatus, string> = {
  unsupported: 'This browser cannot show notifications.',
  default: 'Notifications are off.',
  granted: 'Notifications are on.',
  denied: 'Notifications are blocked.',
};

/** What follows from that, and what can be done about it. */
const STATUS_ADVICE: Record<NotificationStatus, string> = {
  unsupported: 'The reminder inside Renewly works all the same.',
  default:
    'Turn them on to also get a notification on this device when you open Renewly and a charge is coming up. Your browser will ask you to allow it.',
  granted:
    'You get one notification per charge, when you open Renewly and the charge is coming up. To stop them, block notifications for this site in your browser’s settings.',
  denied:
    'To get them, allow notifications for this site in your browser’s settings, then come back here. The reminder inside Renewly works all the same.',
};

/**
 * The reminders part of the settings screen: what Renewly reminds about, and the one place
 * where it asks for permission to show notifications.
 */
export function ReminderSettings() {
  const headingId = useId();
  const settings = useSettings();
  const { notifications } = useShellContext();
  const [asking, setAsking] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);

  async function turnOn() {
    setAsking(true);
    try {
      const answer = await notifications.request();
      // With an answer, the button goes away. Keep the keyboard on what replaced it.
      if (answer !== 'default') statusRef.current?.focus();
    } finally {
      setAsking(false);
    }
  }

  return (
    <section aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
      <h2 id={headingId} className="text-lg font-semibold">
        Reminders
      </h2>
      {settings.status === 'ready' ? (
        <p className={`mt-1 text-sm ${mutedTextClass}`}>
          Renewly reminds you of charges that are {reminderReach(settings.data.reminderDaysBefore)},
          in a note at the top of every screen.
        </p>
      ) : null}

      <h3 className="mt-5 text-base font-semibold">Notifications</h3>
      {/* Announced when it changes: the answer to "Turn on notifications" arrives here. */}
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className="mt-1 rounded-sm text-sm font-medium"
      >
        {STATUS_TEXT[notifications.status]}
      </p>
      <p className={`mt-1 max-w-prose text-sm ${mutedTextClass}`}>
        {STATUS_ADVICE[notifications.status]}
      </p>
      {notifications.status === 'default' ? (
        <button
          type="button"
          disabled={asking}
          onClick={() => void turnOn()}
          className={`mt-4 ${primaryButtonClass}`}
        >
          Turn on notifications
        </button>
      ) : null}
    </section>
  );
}
