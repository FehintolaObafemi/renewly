import { useEffect, useState } from 'react';
import { todayIso, type IsoDate } from '../lib/dates';

/** How often an open tab checks whether midnight has passed. */
const CHECK_EVERY_MS = 60_000;

/**
 * Today's date, kept current. An app left open overnight, or reopened from the background
 * the next morning, moves on to the new day by itself: the date is checked once a minute
 * and whenever the tab becomes visible again.
 */
export function useToday(): IsoDate {
  const [today, setToday] = useState(() => todayIso());

  useEffect(() => {
    // Setting the same date again does not re-render, so checking often costs nothing.
    const check = () => setToday(todayIso());
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  return today;
}
