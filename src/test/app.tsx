import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { AppRoutes } from '../App';

/** Where a test opens the app: a path, optionally with the router state it arrived with. */
type Entry = string | { pathname: string; state?: unknown };

/** Renders the whole app, opened at `entry`, with an in-memory address bar. */
export function renderApp(entry: Entry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

/** The text of the page's main heading. */
export const pageHeading = () => screen.getByRole('heading', { level: 1 }).textContent;

/**
 * Fixes "today" for a test: the clock reads noon local time on the given day. Only the date
 * is faked; timers keep running, so waiting for the screen to update still works. Undo it
 * with `vi.useRealTimers()` in `afterEach`.
 */
export function freezeToday(year: number, month: number, day: number): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year, month - 1, day, 12, 0, 0));
}

/** The list of subscriptions, once it has loaded. */
export function findSubscriptionList(): Promise<HTMLElement> {
  return screen.findByRole('list', { name: 'Subscriptions' });
}

/** The names of the subscriptions on screen, in the order they are listed. */
export function listedNames(): string[] {
  const list = screen.getByRole('list', { name: 'Subscriptions' });
  return within(list)
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.firstElementChild?.textContent ?? '');
}

/** The list row for the subscription with this name. */
export function rowFor(name: string): HTMLElement {
  const list = screen.getByRole('list', { name: 'Subscriptions' });
  const row = within(list)
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('link', { name: `Edit ${name}` }) !== null);
  if (!row) throw new Error(`There is no row for "${name}"`);
  return row;
}
