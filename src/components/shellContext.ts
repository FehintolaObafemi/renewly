import { useOutletContext } from 'react-router';
import type { Notifications } from '../hooks/useNotifications';
import type { CalendarView } from '../lib/calendar';
import type { ListFilters } from '../lib/subscriptionList';

/**
 * State that the app shell keeps for the screens inside it. It lives as long as the shell is
 * on screen, so it survives moving from one screen to another but not a reload.
 */
export interface ShellContext {
  /** How the list of subscriptions is searched, filtered and sorted. */
  listFilters: ListFilters;
  setListFilters: (filters: ListFilters) => void;
  /** Which month the calendar shows and which of its days is picked. */
  calendarView: CalendarView;
  setCalendarView: (view: CalendarView) => void;
  /**
   * Whether the browser may show notifications, and the way to ask. Kept here because the
   * shell sends the reminders and the settings screen asks for the permission.
   */
  notifications: Notifications;
}

/** For screens rendered inside the app shell. Throws anywhere else. */
export function useShellContext(): ShellContext {
  const context = useOutletContext<ShellContext | undefined>();
  if (!context) throw new Error('This screen must be rendered inside the app shell');
  return context;
}
