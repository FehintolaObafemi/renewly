import { cx } from '../lib/classNames';
import { STATUS_LABELS } from '../lib/labels';
import type { Status } from '../lib/schemas';

interface StatusBadgeProps {
  status: Status;
}

const TONES: Record<Status, string> = {
  active: 'bg-teal-100 text-teal-900 dark:bg-teal-400/15 dark:text-teal-200',
  paused: 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200',
  cancelled: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200',
};

/** A small label that says whether a subscription is active, paused or cancelled. */
export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold',
        TONES[status],
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
