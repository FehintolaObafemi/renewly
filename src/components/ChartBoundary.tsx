import { Component, type ReactNode } from 'react';

interface ChartBoundaryProps {
  /** Shown in place of the chart when it cannot be loaded or drawn. */
  fallback: ReactNode;
  children: ReactNode;
}

interface ChartBoundaryState {
  failed: boolean;
}

/**
 * Keeps a chart that fails from taking the screen down with it. The charts are loaded on
 * demand, so the download can fail (a dropped connection, a new version deployed halfway
 * through a visit). The figures around the chart do not depend on it and stay on screen.
 */
export class ChartBoundary extends Component<ChartBoundaryProps, ChartBoundaryState> {
  override state: ChartBoundaryState = { failed: false };

  static getDerivedStateFromError(): ChartBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error('A chart could not be shown', error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
