import { useEffect } from 'react';
import { rollForwardSubscriptions } from '../db/subscriptionRepository';
import { useToday } from './useToday';

/**
 * Keeps every active subscription's next charge date in the future: when the app opens,
 * and again whenever the day changes while it is open, dates that have passed are moved on
 * to the next charge.
 */
export function useKeepChargeDatesCurrent(): void {
  const today = useToday();

  useEffect(() => {
    rollForwardSubscriptions(today).catch((error: unknown) => {
      console.error('Could not bring the next charge dates up to date', error);
    });
  }, [today]);
}
