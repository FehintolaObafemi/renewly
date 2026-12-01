import { useOutletContext } from 'react-router';
import type { ListFilters } from '../lib/subscriptionList';

/**
 * State that the app shell keeps for the screens inside it. It lives as long as the shell is
 * on screen, so it survives moving from one screen to another but not a reload.
 */
export interface ShellContext {
  /** How the list of subscriptions is searched, filtered and sorted. */
  listFilters: ListFilters;
  setListFilters: (filters: ListFilters) => void;
}

/** For screens rendered inside the app shell. Throws anywhere else. */
export function useShellContext(): ShellContext {
  const context = useOutletContext<ShellContext | undefined>();
  if (!context) throw new Error('This screen must be rendered inside the app shell');
  return context;
}
