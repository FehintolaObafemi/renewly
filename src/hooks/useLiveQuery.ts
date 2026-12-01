import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

/** Where a database read has got to. */
export type QueryState<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: Error };

const LOADING = { status: 'loading' } as const;

function toError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(String(reason));
}

/**
 * Runs a database read and keeps its result up to date: whenever something the read looked
 * at changes (in this tab or another), it runs again and the component re-renders.
 *
 * `query` must keep the same identity between renders (a module-level function, or one
 * wrapped in `useCallback`). A new function means a new read, starting from "loading".
 */
export function useLiveQuery<T>(query: () => Promise<T>): QueryState<T> {
  // The result is stored with the query it belongs to, so that after `query` changes the
  // previous query's result is never shown as if it were the new one's.
  const [result, setResult] = useState<{ query: () => Promise<T>; state: QueryState<T> }>();

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (data) => setResult({ query, state: { status: 'ready', data } }),
      error: (reason: unknown) =>
        setResult({ query, state: { status: 'error', error: toError(reason) } }),
    });
    return () => subscription.unsubscribe();
  }, [query]);

  return result?.query === query ? result.state : LOADING;
}
