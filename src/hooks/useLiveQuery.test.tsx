import { act, renderHook, waitFor } from '@testing-library/react';
import { useCallback } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { resetDatabase } from '../test/database';
import { makeSubscription } from '../test/factories';
import { useLiveQuery } from './useLiveQuery';

const countSubscriptions = () => db.subscriptions.count();
const failingQuery = () => Promise.reject(new Error('The database is unavailable'));
// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a rejection that is not an Error is exactly what this query is for
const failingWithText = () => Promise.reject('plain text reason');

beforeEach(resetDatabase);

describe('useLiveQuery', () => {
  it('starts as loading, then has the result', async () => {
    await db.subscriptions.add(makeSubscription());
    const { result } = renderHook(() => useLiveQuery(countSubscriptions));

    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 1 }));
  });

  it('updates by itself when the data changes', async () => {
    const { result } = renderHook(() => useLiveQuery(countSubscriptions));
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 0 }));

    await act(() => db.subscriptions.add(makeSubscription()));
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 1 }));

    await act(() => db.subscriptions.bulkAdd([makeSubscription(), makeSubscription()]));
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 3 }));

    await act(() => db.subscriptions.clear());
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 0 }));
  });

  it('reports a failed read as an error', async () => {
    const { result } = renderHook(() => useLiveQuery(failingQuery));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current).toEqual({
      status: 'error',
      error: new Error('The database is unavailable'),
    });
  });

  it('turns a failure that is not an Error into one', async () => {
    const { result } = renderHook(() => useLiveQuery(failingWithText));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current).toEqual({ status: 'error', error: new Error('plain text reason') });
  });

  it('starts again from loading when the query changes, never showing the old result', async () => {
    const netflix = makeSubscription({ name: 'Netflix' });
    const spotify = makeSubscription({ name: 'Spotify' });
    await db.subscriptions.bulkAdd([netflix, spotify]);

    const seen: unknown[] = [];
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => {
        const query = useCallback(async () => (await db.subscriptions.get(id))?.name, [id]);
        const state = useLiveQuery(query);
        seen.push(
          state.status === 'ready'
            ? `${id === netflix.id ? 'A' : 'B'}:${state.data}`
            : state.status,
        );
        return state;
      },
      { initialProps: { id: netflix.id } },
    );
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 'Netflix' }));

    rerender({ id: spotify.id });
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: 'Spotify' }));

    // While asking for B, the name of A was never handed out.
    expect(seen).not.toContain('B:Netflix');
  });

  it('stops listening once the component is gone', async () => {
    let runs = 0;
    const countingQuery = () => {
      runs += 1;
      return db.subscriptions.count();
    };
    const { result, unmount } = renderHook(() => useLiveQuery(countingQuery));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const runsWhileMounted = runs;

    unmount();
    await db.subscriptions.add(makeSubscription());
    await db.subscriptions.count();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(runs).toBe(runsWhileMounted);
  });
});
