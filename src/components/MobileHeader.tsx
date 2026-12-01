import { Link, NavLink } from 'react-router';
import { cx } from '../lib/classNames';
import { Logo } from './Logo';
import { SETTINGS_NAV } from './navigation';

/** Mobile top bar: the brand on the left and Settings on the right. Hidden from md up. */
export function MobileHeader() {
  const { to, label, icon: Icon } = SETTINGS_NAV;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden dark:border-slate-800 dark:bg-slate-900">
      <Link to="/" className="flex items-center gap-2 rounded-lg py-1 pr-2">
        <Logo className="size-7" />
        <span className="text-base font-semibold tracking-tight">Renewly</span>
      </Link>

      <NavLink
        to={to}
        aria-label={label}
        className={({ isActive }) =>
          cx(
            '-mr-2 flex size-11 items-center justify-center rounded-full transition-colors',
            isActive
              ? 'bg-teal-100 text-teal-800 dark:bg-teal-400/15 dark:text-teal-300'
              : 'text-slate-600 dark:text-slate-400',
          )
        }
      >
        <Icon className="size-6" />
      </NavLink>
    </header>
  );
}
