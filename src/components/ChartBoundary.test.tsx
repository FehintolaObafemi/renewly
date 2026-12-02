import { render, screen } from '@testing-library/react';
import { lazy, Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartBoundary } from './ChartBoundary';

function BrokenChart(): never {
  throw new Error('the chart blew up');
}

// React reports an error thrown while drawing to the window as well as to the boundary.
// These tests throw on purpose, so that report is kept out of the test output.
const quiet = (event: ErrorEvent) => event.preventDefault();
beforeEach(() => window.addEventListener('error', quiet));
afterEach(() => window.removeEventListener('error', quiet));

describe('ChartBoundary', () => {
  it('shows the chart when all is well', () => {
    render(
      <ChartBoundary fallback={<p>No chart</p>}>
        <p>A chart</p>
      </ChartBoundary>,
    );

    expect(screen.getByText('A chart')).toBeInTheDocument();
    expect(screen.queryByText('No chart')).not.toBeInTheDocument();
  });

  it('shows the fallback instead of a chart that fails, and keeps the rest of the screen', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <div>
        <p>The figures</p>
        <ChartBoundary fallback={<p>No chart</p>}>
          <BrokenChart />
        </ChartBoundary>
      </div>,
    );

    expect(screen.getByText('No chart')).toBeInTheDocument();
    expect(screen.getByText('The figures')).toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith('A chart could not be shown', expect.any(Error));
  });

  it('copes with a chart whose code cannot be downloaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Unreachable = lazy<() => null>(() => Promise.reject(new Error('offline')));

    render(
      <ChartBoundary fallback={<p>No chart</p>}>
        <Suspense fallback={<p>Loading</p>}>
          <Unreachable />
        </Suspense>
      </ChartBoundary>,
    );

    expect(await screen.findByText('No chart')).toBeInTheDocument();
  });

  it('can show nothing at all in place of a chart that fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { container } = render(
      <ChartBoundary fallback={null}>
        <BrokenChart />
      </ChartBoundary>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
