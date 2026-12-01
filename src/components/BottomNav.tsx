import { NavLink } from 'react-router';
import { cx } from '../lib/classNames';
import { PRIMARY_NAV } from './navigation';

/** Mobile navigation: a bar fixed to the bottom of the screen, hidden from md up. */
export function BottomNav() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-slate-800 dark:bg-slate-900"
    >
      <ul className="mx-auto flex max-w-lg">
        {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
          <li key={to} className="min-w-0 flex-auto">
            <NavLink
              to={to}
              className={({ isActive }) =>
                cx(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[0.6875rem] leading-4 font-medium -outline-offset-2',
                  isActive
                    ? 'text-teal-800 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cx(
                      'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                      isActive && 'bg-teal-100 dark:bg-teal-400/15',
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="max-w-full truncate">{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
