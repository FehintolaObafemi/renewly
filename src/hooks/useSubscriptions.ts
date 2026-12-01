import { useCallback } from 'react';
import { getSubscription, listSubscriptions } from '../db/subscriptionRepository';
import type { Subscription } from '../lib/schemas';
import { useLiveQuery, type QueryState } from './useLiveQuery';

/** Every subscription, kept up to date as they are added, edited and deleted. */
export function useSubscriptions(): QueryState<Subscription[]> {
  return useLiveQuery(listSubscriptions);
}

/** One subscription, kept up to date. The data is null when there is none with that id. */
export function useSubscription(id: string): QueryState<Subscription | null> {
  const query = useCallback(async () => (await getSubscription(id)) ?? null, [id]);
  return useLiveQuery(query);
}
