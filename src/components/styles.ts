/** Class names shared by several screens, so buttons and links look the same everywhere. */

/** A link or button that is the main action on a screen. At least 44px tall for touch. */
export const primaryButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-400 dark:text-slate-950 dark:hover:bg-teal-300';

/** A link inside running text. Underlined so it does not rely on colour alone. */
export const linkClass =
  'rounded-sm font-medium text-teal-700 underline underline-offset-4 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200';

/** Secondary text: descriptions, hints and captions. */
export const mutedTextClass = 'text-slate-600 dark:text-slate-400';
