import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { roundScale } from '../lib/chartScale';
import { formatMoney, formatMoneyCompact } from '../lib/money';
import { BAR_COLOR } from './chartColors';
import { ChartTooltip } from './ChartTooltip';

/** One bar: a month and what is charged in it. */
export interface ProjectionBar {
  /** The month in full, for the box that follows the pointer: "June 2025". */
  label: string;
  /** The month in a few letters, for under the bar: "Jun". */
  shortLabel: string;
  totalCents: number;
}

interface ProjectionChartProps {
  bars: readonly ProjectionBar[];
  /** The currency the amounts are in. */
  currency: string;
}

const AXIS_TEXT = { fill: 'currentColor', fontSize: 12 } as const;

/**
 * What is charged month by month, as bars. It fills the box it is put in and takes the
 * colour of its lines and labels from the text colour around it.
 *
 * This is the picture only. It is not reachable by keyboard and says nothing to a screen
 * reader on its own: whoever uses it lists the same figures as text next to it and hides
 * the picture from assistive technology.
 */
export default function ProjectionChart({ bars, currency }: ProjectionChartProps) {
  // The months are told apart by their position: a short label such as "Jun" can repeat.
  const data = bars.map((bar, index) => ({ ...bar, index }));
  const scale = roundScale(Math.max(0, ...bars.map(({ totalCents }) => totalCents)));

  return (
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 256 }}>
      <BarChart
        data={data}
        accessibilityLayer={false}
        margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
        barCategoryGap="20%"
      >
        <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.2} />
        <XAxis
          dataKey="index"
          tickFormatter={(index: number) => data[index]?.shortLabel ?? ''}
          // On a narrow screen there is no room for twelve labels. Keep the current month's.
          interval="preserveStart"
          tick={AXIS_TEXT}
          tickLine={false}
          axisLine={{ stroke: 'currentColor', strokeOpacity: 0.4 }}
        />
        <YAxis
          width="auto"
          domain={[0, scale.at(-1) ?? 0]}
          ticks={scale}
          tickFormatter={(cents: number) => formatMoneyCompact(cents, currency)}
          tick={AXIS_TEXT}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          cursor={{ fill: 'currentColor', fillOpacity: 0.1 }}
          content={({ active, payload }) => {
            const bar = payload[0]?.payload as (typeof data)[number] | undefined;
            if (!active || bar === undefined) return null;
            return (
              <ChartTooltip title={bar.label}>{formatMoney(bar.totalCents, currency)}</ChartTooltip>
            );
          }}
        />
        <Bar
          dataKey="totalCents"
          fill={BAR_COLOR}
          radius={[4, 4, 0, 0]}
          maxBarSize={56}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
