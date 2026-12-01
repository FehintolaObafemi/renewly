/** Class names shared by several screens, so buttons and links look the same everywhere. */

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';

/** A link or button that is the main action on a screen. At least 44px tall for touch. */
export const primaryButtonClass = `${buttonBase} bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-400 dark:text-slate-950 dark:hover:bg-teal-300`;

/** A link or button for a second, less important action. */
export const secondaryButtonClass = `${buttonBase} border border-slate-500 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800`;

/** A button that destroys something, such as "Delete". */
export const dangerButtonClass = `${buttonBase} bg-red-700 text-white hover:bg-red-800 dark:bg-red-400 dark:text-slate-950 dark:hover:bg-red-300`;

/** A small, quiet button for an action on one row of a list. */
export const rowActionClass =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';

/** A link inside running text. Underlined so it does not rely on colour alone. */
export const linkClass =
  'rounded-sm font-medium text-teal-700 underline underline-offset-4 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200';

/** Secondary text: descriptions, hints and captions. */
export const mutedTextClass = 'text-slate-600 dark:text-slate-400';

/**
 * A text box, select or text area. The text is 16px so that phones do not zoom in on focus,
 * and the border is dark enough to be seen on its own. A field with a problem turns red.
 */
export const inputClass =
  'block min-h-11 w-full rounded-lg border border-slate-500 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 aria-invalid:border-red-700 aria-invalid:ring-1 aria-invalid:ring-red-700 dark:border-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:aria-invalid:border-red-400 dark:aria-invalid:ring-red-400';

/** A white panel that groups related content. */
export const cardClass =
  'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';
