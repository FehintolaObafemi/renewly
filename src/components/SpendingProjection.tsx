import { lazy, Suspense, useId } from 'react';
import type { MonthProjection } from '../lib/dashboard';
import { formatMonth } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { ChartBoundary } from './ChartBoundary';
import type { ProjectionBar } from './ProjectionChart';
import { cardClass, linkClass, mutedTextClass } from './styles';

// Recharts is big. It is downloaded only when a chart is about to be shown.
const ProjectionChart = lazy(() => import('./ProjectionChart'));

interface SpendingProjectionProps {
  /** One entry per calendar month, starting with the current one. */
  months: readonly MonthProjection[];
  currency: string;
}

/**
 * What is still to be charged in each of the coming months: a bar chart, and the same
 * figures as a table for anyone who cannot see the chart or wants the exact amounts.
 */
export function SpendingProjection({ months, currency }: SpendingProjectionProps) {
  const headingId = useId();
  const [currentMonth] = months;
  const hasCharges = months.some(({ totalCents }) => totalCents > 0);

  const bars: ProjectionBar[] = months.map(({ month, totalCents }, index) => ({
    // The first month is only what is left of it, and says so wherever it is named in full.
    label: index === 0 ? `${formatMonth(month)} (from today)` : formatMonth(month),
    shortLabel: formatMonth(month, 'short'),
    totalCents,
  }));

  return (
    <section aria-labelledby={headingId} className={`${cardClass} p-5 md:p-6`}>
      <h2 id={headingId} className="text-lg font-semibold">
        Next {months.length} months
      </h2>
      <p className={`text-sm ${mutedTextClass}`}>
        The charges still to come, month by month.
        {currentMonth ? ` ${formatMonth(currentMonth.month)} counts from today.` : null}
      </p>

      {hasCharges ? (
        <>
          <div aria-hidden="true" className={`mt-4 h-64 ${mutedTextClass}`}>
            <ChartBoundary
              fallback={
                <p className="flex h-full items-center justify-center text-center text-sm">
                  The chart could not be loaded. The figures are in the table below.
                </p>
              }
            >
              <Suspense fallback={null}>
                <ProjectionChart bars={bars} currency={currency} />
              </Suspense>
            </ChartBoundary>
          </div>

          <details className="mt-3">
            <summary className={`inline-flex min-h-11 cursor-pointer items-center ${linkClass}`}>
              Month-by-month figures
            </summary>
            <table className="mt-2 w-full max-w-md text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left dark:border-slate-700">
                  <th scope="col" className="py-2 font-semibold">
                    Month
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    Charges due
                  </th>
                </tr>
              </thead>
              <tbody>
                {bars.map(({ label, totalCents }) => (
                  <tr key={label} className="border-b border-slate-200 dark:border-slate-800">
                    <th scope="row" className="py-2 text-left font-normal">
                      {label}
                    </th>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(totalCents, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <p className={`mt-4 ${mutedTextClass}`}>
          No charges are expected in the next {months.length} months.
        </p>
      )}
    </section>
  );
}
