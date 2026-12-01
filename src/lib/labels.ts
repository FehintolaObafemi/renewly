import type { Status } from './schemas';

/** Names for the three statuses, as shown in forms and badges. */
export const STATUS_LABELS: Record<Status, string> = {
  active: 'Active',
  paused: 'Paused',
  cancelled: 'Cancelled',
};

/** What each usage rating means, from 1 (never) to 5 (all the time). */
export const USAGE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Never',
  2: 'Rarely',
  3: 'Sometimes',
  4: 'Often',
  5: 'All the time',
};

export const USAGE_RATINGS = [1, 2, 3, 4, 5] as const;
