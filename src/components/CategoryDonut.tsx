import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatShare, type CategorySpend } from '../lib/dashboard';
import { formatMoney } from '../lib/money';
import { CATEGORY_COLORS, CHART_SURFACE_COLOR } from './chartColors';
import { ChartTooltip } from './ChartTooltip';

interface CategoryDonutProps {
  /** Biggest first. The slices are drawn clockwise from the top in this order. */
  categories: readonly CategorySpend[];
  /** The currency the amounts are in. */
  currency: string;
}

/**
 * Monthly spending per category as a ring. It fills the box it is put in.
 *
 * This is the picture only. It is not reachable by keyboard and says nothing to a screen
 * reader on its own: whoever uses it lists the same figures as text next to it and hides
 * the picture from assistive technology.
 */
export default function CategoryDonut({ categories, currency }: CategoryDonutProps) {
  const slices = categories.map(({ category, monthlyCents, share }) => ({
    category,
    monthlyCents,
    share,
    fill: CATEGORY_COLORS[category],
  }));

  return (
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 208, height: 208 }}>
      <PieChart accessibilityLayer={false} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <Pie
          data={slices}
          dataKey="monthlyCents"
          nameKey="category"
          innerRadius="64%"
          outerRadius="100%"
          startAngle={90}
          endAngle={-270}
          stroke={CHART_SURFACE_COLOR}
          strokeWidth={2}
          isAnimationActive={false}
          rootTabIndex={-1}
        />
        <Tooltip
          content={({ active, payload }) => {
            const slice = payload[0]?.payload as (typeof slices)[number] | undefined;
            if (!active || slice === undefined) return null;
            return (
              <ChartTooltip title={slice.category}>
                {formatMoney(slice.monthlyCents, currency)} / month · {formatShare(slice.share)}
              </ChartTooltip>
            );
          }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
