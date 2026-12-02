import type { ReactNode } from 'react';

interface ChartTooltipProps {
  /** What the pointer is over: a month, a category. */
  title: string;
  children: ReactNode;
}

/** The small box that follows the pointer over a chart. */
export function ChartTooltip({ title, children }: ChartTooltipProps) {
  return (
    <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-md dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
      <p className="font-medium">{title}</p>
      <p className="tabular-nums">{children}</p>
    </div>
  );
}
