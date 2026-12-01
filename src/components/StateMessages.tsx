import type { ReactNode } from 'react';
import { mutedTextClass } from './styles';

/** Shown for the moment it takes to read from the database. */
export function LoadingMessage({ children = 'Loading…' }: { children?: ReactNode }) {
  return (
    <p role="status" className={mutedTextClass}>
      {children}
    </p>
  );
}

/** Something went wrong. Announced straight away by screen readers. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-700 bg-red-50 px-4 py-3 text-sm font-medium text-red-900 dark:border-red-400 dark:bg-red-950 dark:text-red-100"
    >
      {children}
    </div>
  );
}

/** Something worked. Meant to sit inside an element with role="status" so it is announced. */
export function SuccessMessage({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-teal-700 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100">
      {children}
    </p>
  );
}
