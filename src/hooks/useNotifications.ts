import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  notificationStatus,
  requestNotificationPermission,
  type NotificationStatus,
} from '../lib/notifications';

/** Where notifications stand, and the way to ask for them. */
export interface Notifications {
  status: NotificationStatus;
  /**
   * Asks the browser for permission to show notifications, and resolves with where things
   * stand afterwards. Call it from a click. The browser only really asks the first time.
   */
  request: () => Promise<NotificationStatus>;
}

/**
 * Whether this browser may show notifications for Renewly, kept current: the answer can
 * change behind the app's back, in the browser's own settings, so it is read again whenever
 * the tab is looked at.
 */
export function useNotifications(): Notifications {
  const [status, setStatus] = useState(notificationStatus);

  useEffect(() => {
    // Setting the same status again does not re-render, so checking often costs nothing.
    const check = () => setStatus(notificationStatus());
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  const request = useCallback(async () => {
    const answer = await requestNotificationPermission();
    setStatus(answer);
    return answer;
  }, []);

  return useMemo(() => ({ status, request }), [status, request]);
}
