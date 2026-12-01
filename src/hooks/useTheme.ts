import { useLayoutEffect } from 'react';
import type { Theme } from '../lib/schemas';
import { resolveTheme, type ResolvedTheme } from '../lib/theme';
import { useMediaQuery } from './useMediaQuery';

/**
 * Applies the theme to the whole page by setting `data-theme` on `<html>`, which the
 * Tailwind `dark:` variant and the base styles in index.css key off.
 *
 * "system" (the default for a new user) follows the device and updates live when the
 * device switches between light and dark.
 */
export function useTheme(theme: Theme = 'system'): ResolvedTheme {
  const systemPrefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolved = resolveTheme(theme, systemPrefersDark);

  // A layout effect runs before the browser paints, so the first frame is already right.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  return resolved;
}
