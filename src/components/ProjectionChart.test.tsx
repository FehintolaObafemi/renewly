import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ProjectionChart, { type ProjectionBar } from './ProjectionChart';

const BARS: ProjectionBar[] = [
  { label: 'June 2025 (from today)', shortLabel: 'Jun', totalCents: 8447 },
  { label: 'July 2025', shortLabel: 'Jul', totalCents: 15396 },
  { label: 'August 2025', shortLabel: 'Aug', totalCents: 24345 },
  { label: 'September 2025', shortLabel: 'Sep', totalCents: 0 },
];

function renderChart(bars: ProjectionBar[] = BARS, currency = 'USD') {
  const view = render(<ProjectionChart bars={bars} currency={currency} />);
  const texts = (selector: string) =>
    [...view.container.querySelectorAll(selector)].map((element) => element.textContent);
  return {
    ...view,
    rectangles: [...view.container.querySelectorAll('.recharts-bar-rectangle path')],
    monthLabels: () => texts('.recharts-xAxis-tick-labels text'),
    scaleLabels: () => texts('.recharts-yAxis-tick-labels text'),
  };
}

describe('ProjectionChart', () => {
  it('draws a bar for every month that has charges, as tall as its amount', () => {
    const { rectangles } = renderChart();
    const heights = rectangles.map((bar) => Number(bar.getAttribute('height')));

    // September has no charges, so there is nothing to draw for it.
    expect(heights).toHaveLength(3);
    const [june = 0, july = 0, august = 0] = heights;
    expect(july / june).toBeCloseTo(15396 / 8447, 3);
    expect(august / june).toBeCloseTo(24345 / 8447, 3);
  });

  it('measures the bars against the scale next to them', () => {
    const { container, rectangles } = renderChart();
    const lines = [...container.querySelectorAll('.recharts-cartesian-grid-horizontal line')].map(
      (line) => Number(line.getAttribute('y1')),
    );
    const plotHeight = Math.max(...lines) - Math.min(...lines);
    const august = Number(rectangles[2]?.getAttribute('height'));

    // The scale runs from $0 to $250, so a month of $243.45 stops just short of the top.
    expect(lines).toHaveLength(6);
    expect(august / plotHeight).toBeCloseTo(24345 / 25000, 3);
  });

  it('names every month under its bar, including one without charges', () => {
    expect(renderChart().monthLabels()).toEqual(['Jun', 'Jul', 'Aug', 'Sep']);
  });

  it('tells two months with the same short name apart', () => {
    const twoJunes: ProjectionBar[] = [
      { label: 'June 2025', shortLabel: 'Jun', totalCents: 1000 },
      { label: 'July 2025', shortLabel: 'Jul', totalCents: 2000 },
      { label: 'June 2026', shortLabel: 'Jun', totalCents: 3000 },
    ];
    const { rectangles, monthLabels } = renderChart(twoJunes);

    expect(monthLabels()).toEqual(['Jun', 'Jul', 'Jun']);
    expect(rectangles).toHaveLength(3);
  });

  it('labels the scale in round amounts of money, starting from zero', () => {
    expect(renderChart().scaleLabels()).toEqual(['$0', '$50', '$100', '$150', '$200', '$250']);
  });

  it('labels the scale in the currency it is given', () => {
    const labels = renderChart(BARS, 'EUR').scaleLabels();
    expect(labels[0]).toBe('€0');
    expect(labels.at(-1)).toBe('€250');
  });

  it('draws the bars in the chart colour', () => {
    for (const bar of renderChart().rectangles) {
      expect(bar).toHaveAttribute('fill', 'var(--chart-bar)');
    }
  });

  it('takes the colour of its lines and labels from the text around it', () => {
    const { container } = renderChart();
    for (const label of container.querySelectorAll('.recharts-cartesian-axis-tick-value')) {
      expect(label).toHaveAttribute('fill', 'currentColor');
    }
    for (const line of container.querySelectorAll('.recharts-cartesian-grid line')) {
      expect(line).toHaveAttribute('stroke', 'currentColor');
    }
  });

  it('says which month and how much when the pointer is over a bar', async () => {
    const { container } = renderChart();
    const chart = container.querySelector('.recharts-wrapper');
    if (!chart) throw new Error('The chart was not drawn');
    expect(screen.queryByText('July 2025')).not.toBeInTheDocument();

    // jsdom lays nothing out, so the chart sits at 0,0: this is a point over the second bar.
    const july = container.querySelectorAll('.recharts-bar-rectangle path')[1];
    const x = Number(july?.getAttribute('x')) + Number(july?.getAttribute('width')) / 2;
    fireEvent.mouseMove(chart, { clientX: x, clientY: 120 });

    expect(await screen.findByText('July 2025')).toBeInTheDocument();
    expect(screen.getByText('$153.96')).toBeInTheDocument();
  });

  it('is not a stop for the keyboard', () => {
    const { container } = renderChart();
    const stops = [...container.querySelectorAll('[tabindex]')].filter(
      (element) => element.getAttribute('tabindex') !== '-1',
    );
    expect(stops).toEqual([]);
  });
});
