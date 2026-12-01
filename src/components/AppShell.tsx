import { Outlet } from 'react-router';
import { BottomNav } from './BottomNav';
import { MobileHeader } from './MobileHeader';
import { Sidebar } from './Sidebar';
import { SkipLink } from './SkipLink';

const MAIN_ID = 'main';

/**
 * The frame around every screen except /welcome: a sidebar on desktop, and a top bar plus
 * bottom navigation on mobile. The current route renders inside <main>.
 */
export function AppShell() {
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
          <Outlet />
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
