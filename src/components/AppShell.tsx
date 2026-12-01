import { useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { useKeepChargeDatesCurrent } from '../hooks/useKeepChargeDatesCurrent';
import { DEFAULT_FILTERS } from '../lib/subscriptionList';
import { BottomNav } from './BottomNav';
import { MobileHeader } from './MobileHeader';
import type { ShellContext } from './shellContext';
import { Sidebar } from './Sidebar';
import { SkipLink } from './SkipLink';

const MAIN_ID = 'main';

/**
 * The frame around every screen except /welcome: a sidebar on desktop, and a top bar plus
 * bottom navigation on mobile. The current route renders inside <main>.
 */
export function AppShell() {
  useKeepChargeDatesCurrent();

  // Kept here rather than in the list itself, so that the list is still filtered the same
  // way after a trip to the add/edit form and back.
  const [listFilters, setListFilters] = useState(DEFAULT_FILTERS);
  const context = useMemo<ShellContext>(() => ({ listFilters, setListFilters }), [listFilters]);

  return (
    <div className="min-h-dvh md:flex">
      <SkipLink targetId={MAIN_ID} />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        {/* The bottom padding keeps content clear of the fixed bottom navigation on mobile. */}
        <main
          id={MAIN_ID}
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-28 outline-none md:px-10 md:py-10"
        >
          <Outlet context={context} />
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
