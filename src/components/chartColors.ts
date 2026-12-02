import type { Category } from '../lib/schemas';

/**
 * The colour each category is drawn in, in charts and in their legends. The values are CSS
 * variables defined in `src/index.css`, which gives each one a light and a dark version.
 */
export const CATEGORY_COLORS: Record<Category, string> = {
  Streaming: 'var(--category-streaming)',
  Software: 'var(--category-software)',
  Music: 'var(--category-music)',
  News: 'var(--category-news)',
  Cloud: 'var(--category-cloud)',
  Fitness: 'var(--category-fitness)',
  Gaming: 'var(--category-gaming)',
  Utilities: 'var(--category-utilities)',
  Insurance: 'var(--category-insurance)',
  Other: 'var(--category-other)',
};

/** The colour of the bars in a chart with a single series. */
export const BAR_COLOR = 'var(--chart-bar)';

/** The colour of the card a chart is drawn on, for the gaps between the slices of a donut. */
export const CHART_SURFACE_COLOR = 'var(--chart-surface)';
