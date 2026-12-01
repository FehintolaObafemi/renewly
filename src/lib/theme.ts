import type { Theme } from './schemas';

/** The theme actually shown once "system" has been resolved. */
export type ResolvedTheme = 'light' | 'dark';

/** Turns the saved preference into the theme to show, following the device for "system". */
export function resolveTheme(theme: Theme, systemPrefersDark: boolean): ResolvedTheme {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light';
  return theme;
}
