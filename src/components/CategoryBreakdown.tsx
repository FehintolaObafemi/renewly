import { lazy, Suspense, useId } from 'react';
import { formatShare, type CategorySpend } from '../lib/dashboard';
import { formatMoney } from '../lib/money';
import { ChartBoundary } from './ChartBoundary';
import { CATEGORY_COLORS } from './chartColors';
import { cardClass, mutedTextClass } from './styles';

// Recharts is big. It is downloaded only when a chart is about to be shown.
const CategoryDonut = lazy(() => import('./CategoryDonut'));

interface CategoryBreakdownProps {
  /** Biggest first. */
  categories: readonly CategorySpend[];
  /** What the categories add up to per month. */
  monthlyCents: number;
  currency: string;
}

/**
 * Where the money goes: a donut of monthly spending per category, and the same figures as
 * a list. The list is the real content; the donut is hidden from assistive technology.
 */
export function CategoryBreakdown({ categories, monthlyCents, currency }: CategoryBreakdownProps) {
  const headingId = useId();
  const total = formatMoney(monthlyCents, currency);

  return (
    <section aria-labelledby={headingId} className={`${cardClass} @container p-5 md:p-6`}>
      <h2 id={headingId} className="text-lg font-semibold">
        Spending by category
      </h2>
      <p className={`text-sm ${mutedTextClass}`}>What each category costs per month</p>

      {categories.length === 0 ? (
        <p className={`mt-4 ${mutedTextClass}`}>There is no spending to break down yet.</p>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-6 @md:flex-row @md:items-center">
          <div aria-hidden="true" className="relative size-52 shrink-0">
            {/* The middle of the ring. It comes first so that the chart is drawn over it:
                the hole lets it show through, and the box that follows the pointer covers it. */}
            <div className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
              <span
                className={`font-semibold tabular-nums ${total.length > 9 ? 'text-sm' : 'text-lg'}`}
              >
                {total}
              </span>
              <span className={`text-xs ${mutedTextClass}`}>per month</span>
            </div>
            <div className="relative size-full">
              <ChartBoundary fallback={null}>
                <Suspense fallback={null}>
                  <CategoryDonut categories={categories} currency={currency} />
                </Suspense>
              </ChartBoundary>
            </div>
          </div>

          <ul className="w-full min-w-0 space-y-2 text-sm">
            {categories.map(({ category, monthlyCents: cents, share }) => (
              <li
                key={category}
                className="grid grid-cols-[auto_1fr_auto_3rem] items-center gap-x-3"
              >
                <span
                  aria-hidden="true"
                  className="size-3 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[category] }}
                />
                <span className="min-w-0 font-medium break-words">{category}</span>
                <span className="tabular-nums">{formatMoney(cents, currency)}</span>
                <span className={`text-right tabular-nums ${mutedTextClass}`}>
                  {formatShare(share)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
