import type { DashboardSummary } from '../lib/dashboard';
import { formatMoney } from '../lib/money';
import { cardClass, mutedTextClass } from './styles';

interface FigureProps {
  label: string;
  value: string;
  /** One line on what the figure counts. */
  hint: string;
}

/**
 * One headline number. Where there is little room it is a row (label left, number right);
 * where three fit side by side it is a card. That depends on the room the figures have,
 * not on the screen: next to the sidebar a 768px screen leaves less room than a phone.
 */
function Figure({ label, value, hint }: FigureProps) {
  return (
    <div
      className={`${cardClass} grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-4 @2xl:block @2xl:p-5`}
    >
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="row-span-2 text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums @2xl:mt-2 @4xl:text-3xl">
        {value}
      </dd>
      <dd className={`text-sm @2xl:mt-1 ${mutedTextClass}`}>{hint}</dd>
    </div>
  );
}

interface SummaryFiguresProps {
  summary: DashboardSummary;
}

/** The three headline numbers: what it all costs per month and per year, and how many. */
export function SummaryFigures({ summary }: SummaryFiguresProps) {
  const { baseCurrency, monthlyCents, yearlyCents, activeCount, subscriptionCount } = summary;
  const inactiveCount = subscriptionCount - activeCount;

  return (
    <div className="@container">
      <dl className="grid gap-3 @2xl:grid-cols-3 @2xl:gap-4">
        <Figure
          label="Monthly total"
          value={formatMoney(monthlyCents, baseCurrency)}
          hint="Weekly and yearly plans averaged in"
        />
        <Figure
          label="Yearly total"
          value={formatMoney(yearlyCents, baseCurrency)}
          hint="A full year at today’s prices"
        />
        <Figure
          label="Active subscriptions"
          value={String(activeCount)}
          hint={
            inactiveCount === 0
              ? 'None paused or cancelled'
              : `${inactiveCount} more paused or cancelled`
          }
        />
      </dl>
    </div>
  );
}
