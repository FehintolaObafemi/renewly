import { Link, NavLink } from 'react-router';
import { cx } from '../lib/classNames';
import { Logo } from './Logo';
import { PRIMARY_NAV, SETTINGS_NAV } from './navigation';
import { mutedTextClass } from './styles';

const SIDEBAR_NAV = [...PRIMARY_NAV, SETTINGS_NAV];

/**
 * Desktop navigation: a fixed column on the left, shown from the md breakpoint up.
 * It is the page's banner landmark there, as the top bar is on mobile.
 */
export function Sidebar() {
  return (
    <header className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-5 md:flex dark:border-slate-800 dark:bg-slate-900">
      <Link to="/" className="flex items-center gap-2.5 self-start rounded-lg px-3 py-1">
        <Logo className="size-8" />
        <span className="text-lg font-semibold tracking-tight">Renewly</span>
      </Link>

      <nav aria-label="Primary" className="mt-6 flex-1 overflow-y-auto">
        <ul className="space-y-1">
          {SIDEBAR_NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  cx(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-teal-50 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                  )
                }
              >
                <Icon className="size-5 shrink-0" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <p className={cx('px-3 text-xs', mutedTextClass)}>
        No account, no server. Your data stays on this device.
      </p>
    </header>
  );
}
