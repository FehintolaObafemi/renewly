import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import * as repository from '../db/subscriptionRepository';
import { subscriptionSchema } from '../lib/schemas';
import {
  findSubscriptionList,
  freezeToday,
  listedNames,
  pageHeading,
  renderApp,
} from '../test/app';
import { resetDatabase } from '../test/database';
import { makeSubscription } from '../test/factories';

beforeEach(async () => {
  await resetDatabase();
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Load demo data', () => {
  it('is offered on the welcome screen, with a word on what it does', () => {
    renderApp('/welcome');

    expect(screen.getByRole('button', { name: 'Load demo data' })).toBeEnabled();
    expect(screen.getByText(/adds 15 example subscriptions/)).toBeInTheDocument();
  });

  it('loads 15 subscriptions and opens the list to show them', async () => {
    const user = userEvent.setup();
    renderApp('/welcome');

    await user.click(screen.getByRole('button', { name: 'Load demo data' }));

    await findSubscriptionList();
    expect(pageHeading()).toBe('Subscriptions');
    expect(listedNames()).toHaveLength(15);
    expect(screen.getByText('15 subscriptions')).toBeInTheDocument();
    expect(screen.getByText('Demo data loaded: 15 subscriptions to explore')).toBeInTheDocument();
  });

  it('stores realistic, valid subscriptions with charges still to come', async () => {
    const user = userEvent.setup();
    renderApp('/welcome');

    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();

    const stored = await db.subscriptions.toArray();
    expect(stored).toHaveLength(15);
    for (const subscription of stored) {
      expect(subscriptionSchema.parse(subscription)).toEqual(subscription);
      expect(subscription.nextChargeDate > '2025-06-15').toBe(true);
    }
    expect(stored.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Netflix', 'Spotify Premium', 'The New York Times', 'City Gym']),
    );
  });

  it('lists the soonest charge first, with the paused and cancelled plans last', async () => {
    const user = userEvent.setup();
    renderApp('/welcome');

    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();

    const names = listedNames();
    expect(names.slice(0, 3)).toEqual(['Spotify Premium', 'Netflix', 'Audible']);
    expect(names.slice(-2)).toEqual(['City Gym', 'Dropbox Plus']);
  });

  it('adds to the subscriptions that are already there', async () => {
    const user = userEvent.setup();
    const mine = makeSubscription({ name: 'My own plan' });
    await db.subscriptions.add(mine);
    renderApp('/welcome');

    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();

    expect(listedNames()).toHaveLength(16);
    expect(await db.subscriptions.get(mine.id)).toEqual(mine);
  });

  it('never duplicates the demo, however often it is loaded', async () => {
    const user = userEvent.setup();
    const first = renderApp('/welcome');
    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();
    first.unmount();

    renderApp('/welcome');
    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();

    expect(listedNames()).toHaveLength(15);
    expect(await db.subscriptions.count()).toBe(15);
  });

  it('says so and stays put when the data cannot be stored', async () => {
    const user = userEvent.setup();
    vi.spyOn(repository, 'loadDemoData').mockRejectedValue(new Error('storage is blocked'));
    renderApp('/welcome');

    await user.click(screen.getByRole('button', { name: 'Load demo data' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the demo data.');
    expect(pageHeading()).toBe('Welcome to Renewly');
    expect(screen.getByRole('button', { name: 'Load demo data' })).toBeEnabled();
    expect(await db.subscriptions.count()).toBe(0);
  });
});

describe('the rest of the welcome screen', () => {
  it('still leads straight into the app', async () => {
    const user = userEvent.setup();
    renderApp('/welcome');

    await user.click(screen.getByRole('link', { name: 'Go to the dashboard' }));

    expect(pageHeading()).toBe('Dashboard');
    expect(await db.subscriptions.count()).toBe(0);
  });
});
