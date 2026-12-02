import { useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { useKeepChargeDatesCurrent } from '../hooks/useKeepChargeDatesCurrent';
import { useNotifications } from '../hooks/useNotifications';
import { useReminders } from '../hooks/useReminders';
import { DEFAULT_CALENDAR_VIEW } from '../lib/calendar';
import { reminderKey } from '../lib/reminders';
import { DEFAULT_FILTERS } from '../lib/subscriptionList';
import { BottomNav } from './BottomNav';
import { MobileHeader } from './MobileHeader';
import { ReminderBanner } from './ReminderBanner';
import type { ShellContext } from './shellContext';
import { Sidebar } from './Sidebar';
import { SkipLink } from './SkipLink';

const MAIN_ID = 'main';

/**
 * The frame around every screen except /welcome: a sidebar on desktop, and a top bar plus
 * bottom navigation on mobile. The current route renders inside <main>.
 *
 * The shell is also where reminders happen, because it is there whichever screen is open:
 * it shows the reminder banner above the screen and sends the notifications.
 */
export function AppShell() {
  useKeepChargeDatesCurrent();
  const notifications = useNotifications();
  const reminders = useReminders(notifications.status);

  // Dismissing the banner lasts until the app is opened again. It is remembered per charge,
  // so a charge that comes within reach later still gets its turn.
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const remindersToShow = reminders.charges.filter(
    (charge) => !dismissed.includes(reminderKey(charge)),
  );

  // Kept here rather than in the screens themselves, so that the list is still filtered the
  // same way, and the calendar still on the same month, after a trip to another screen.
  const [listFilters, setListFilters] = useState(DEFAULT_FILTERS);
  const [calendarView, setCalendarView] = useState(DEFAULT_CALENDAR_VIEW);
  const context = useMemo<ShellContext>(
    () => ({ listFilters, setListFilters, calendarView, setCalendarView, notifications }),
    [listFilters, calendarView, notifications],
  );

  return (
    <div className="min-h-dvh md:flex">
      <SkipLink targetId={MAIN_ID} />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        <ReminderBanner
          charges={remindersToShow}
          today={reminders.today}
          onDismiss={() => {
            setDismissed(reminders.charges.map(reminderKey));
            // The button that was pressed is about to disappear. The screen is what comes next.
            document.getElementById(MAIN_ID)?.focus();
          }}
        />
        {/* The bottom padding keeps content clear of the fixed bottom navigation on mobile. */}
        <main
          id={MAIN_ID}
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-28 outline-none md:px-10 md:py-10"
        >
          <Outlet context={context} />
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
