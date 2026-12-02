import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CategorySpend } from '../lib/dashboard';
import CategoryDonut from './CategoryDonut';

const CATEGORIES: CategorySpend[] = [
  { category: 'News', monthlyCents: 5000, share: 0.5 },
  { category: 'Streaming', monthlyCents: 3000, share: 0.3 },
  { category: 'Cloud', monthlyCents: 2000, share: 0.2 },
];

function renderDonut(categories: CategorySpend[] = CATEGORIES) {
  const view = render(<CategoryDonut categories={categories} currency="USD" />);
  const slices = [...view.container.querySelectorAll<SVGPathElement>('.recharts-pie-sector path')];
  return { ...view, slices };
}

describe('CategoryDonut', () => {
  it('draws one slice per category, in the order given', () => {
    const { slices } = renderDonut();
    expect(slices.map((slice) => slice.getAttribute('name'))).toEqual([
      'News',
      'Streaming',
      'Cloud',
    ]);
  });

  it('gives each slice the colour of its category', () => {
    const { slices } = renderDonut();
    expect(slices.map((slice) => slice.getAttribute('fill'))).toEqual([
      'var(--category-news)',
      'var(--category-streaming)',
      'var(--category-cloud)',
    ]);
  });

  it('starts at the top and goes clockwise, so the biggest slice comes first', () => {
    const { slices } = renderDonut();
    // The chart is 208px wide in a test, so the top of the ring is at x 104, y 0. Half of
    // the money is one slice: it ends at the very bottom, having gone round the right side.
    expect(slices[0]?.getAttribute('d')).toMatch(/^M 104,0\s+A 104,104,0,\s+0,1,\s+104,208\s/);
  });

  it('draws a ring, not a pie: the middle is left open for the total', () => {
    const { slices } = renderDonut([{ category: 'Music', monthlyCents: 999, share: 1 }]);
    // Each slice has an outer arc (radius 104) and an inner one (64% of that).
    expect(slices).toHaveLength(1);
    expect(slices[0]?.getAttribute('d')).toContain('A 104,104');
    expect(slices[0]?.getAttribute('d')).toContain('A 66.56,66.56');
  });

  it('separates the slices with the colour of the card behind them', () => {
    const { slices } = renderDonut();
    for (const slice of slices) {
      expect(slice).toHaveAttribute('stroke', 'var(--chart-surface)');
    }
  });

  it('says what a slice is when the pointer is over it', async () => {
    const user = userEvent.setup();
    const { slices } = renderDonut();
    expect(screen.queryByText('Streaming')).not.toBeInTheDocument();

    await user.hover(slices[1] as Element);

    expect(await screen.findByText('Streaming')).toBeInTheDocument();
    expect(screen.getByText('$30.00 / month · 30%')).toBeInTheDocument();
  });

  it('is not a stop for the keyboard', () => {
    const { container } = renderDonut();
    const stops = [...container.querySelectorAll('[tabindex]')].filter(
      (element) => element.getAttribute('tabindex') !== '-1',
    );
    expect(stops).toEqual([]);
  });
});
