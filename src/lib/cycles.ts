import type { Cycle } from './schemas';

/** Names for the cycle choices in a form, in the order they are offered. */
export const CYCLE_LABELS: Record<Cycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
  custom: 'Custom',
};

const CYCLE_PERIODS: Record<Exclude<Cycle, 'custom'>, string> = {
  weekly: 'week',
  monthly: 'month',
  quarterly: 'quarter',
  yearly: 'year',
};

/**
 * How often a price is charged, written to follow the amount: "/ month", "/ year",
 * "every 28 days". So `${price} ${describeCycle(...)}` reads "$9.99 / month".
 */
export function describeCycle(cycle: Cycle, intervalDays?: number): string {
  if (cycle !== 'custom') return `/ ${CYCLE_PERIODS[cycle]}`;
  if (intervalDays === undefined) return 'on a custom schedule';
  return intervalDays === 1 ? 'every day' : `every ${intervalDays} days`;
}
