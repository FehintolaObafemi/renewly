import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { db } from '../db/db';
import * as repository from '../db/subscriptionRepository';
import type { Subscription } from '../lib/schemas';
import {
  findSubscriptionList,
  freezeToday,
  listedNames,
  pageHeading,
  renderApp,
  rowFor,
} from '../test/app';
import { resetDatabase } from '../test/database';
import { makeSubscription } from '../test/factories';

/** Three subscriptions that differ in every way the list can search, filter and sort by. */
const netflix = makeSubscription({
  name: 'Netflix',
  category: 'Streaming',
  amountCents: 1799,
  cycle: 'monthly',
  nextChargeDate: '2025-06-25',
  paymentLabel: 'Visa ending 4242',
});
const spotify = makeSubscription({
  name: 'Spotify',
  category: 'Music',
  amountCents: 1199,
  cycle: 'monthly',
  nextChargeDate: '2025-06-17',
  notes: 'Family plan',
});
const office = makeSubscription({
  name: 'Microsoft 365',
  category: 'Software',
  amountCents: 12999,
  cycle: 'yearly',
  nextChargeDate: '2025-08-01',
});

async function renderListWith(...subscriptions: Subscription[]) {
  await db.subscriptions.bulkAdd(subscriptions);
  const view = renderApp('/subscriptions');
  await findSubscriptionList();
  return view;
}

const stored = (id: string) => db.subscriptions.get(id);

beforeEach(async () => {
  await resetDatabase();
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('with no subscriptions', () => {
  it('says so and offers the two ways to start', async () => {
    renderApp('/subscriptions');

    const empty = await screen.findByRole('region', { name: 'No subscriptions yet' });
    expect(
      within(empty).getByRole('link', { name: 'Add your first subscription' }),
    ).toHaveAttribute('href', '/subscriptions/new');
    expect(within(empty).getByRole('link', { name: 'Try it with demo data' })).toHaveAttribute(
      'href',
      '/welcome',
    );
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Subscriptions' })).not.toBeInTheDocument();
  });

  it('shows the list as soon as one is added, without a reload', async () => {
    renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    await act(() => db.subscriptions.add(netflix));

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix']);
    expect(screen.queryByRole('region', { name: 'No subscriptions yet' })).not.toBeInTheDocument();
  });
});

describe('the list', () => {
  it('shows what each subscription is, what it costs and when it renews', async () => {
    await renderListWith(netflix);
    const row = within(rowFor('Netflix'));

    expect(row.getByRole('heading', { level: 2 })).toHaveTextContent('Netflix');
    expect(row.getByText('Streaming · Visa ending 4242')).toBeInTheDocument();
    expect(row.getByText('$17.99')).toBeInTheDocument();
    expect(row.getByText('/ month')).toBeInTheDocument();
    expect(row.getByText(/Next charge/)).toHaveTextContent(
      'Next charge Wed, Jun 25, 2025 (in 10 days)',
    );
    expect(row.getByText('Wed, Jun 25, 2025')).toHaveAttribute('datetime', '2025-06-25');
  });

  it('leaves the payment method out when there is none', async () => {
    await renderListWith(spotify);
    expect(within(rowFor('Spotify')).getByText('Music')).toBeInTheDocument();
  });

  it('adds the monthly equivalent for anything not billed monthly', async () => {
    const paper = makeSubscription({ name: 'Paper', amountCents: 450, cycle: 'weekly' });
    const times = makeSubscription({
      name: 'Times',
      amountCents: 2500,
      cycle: 'custom',
      intervalDays: 28,
    });
    await renderListWith(netflix, office, paper, times);

    expect(within(rowFor('Microsoft 365')).getByText('/ year')).toBeInTheDocument();
    expect(within(rowFor('Microsoft 365')).getByText('about $10.83 / month')).toBeInTheDocument();
    expect(within(rowFor('Paper')).getByText('about $19.50 / month')).toBeInTheDocument();
    expect(within(rowFor('Times')).getByText('every 28 days')).toBeInTheDocument();
    expect(within(rowFor('Times')).getByText('about $27.08 / month')).toBeInTheDocument();
    expect(within(rowFor('Netflix')).queryByText(/about/)).not.toBeInTheDocument();
  });

  it.each([
    ['2025-06-15', 'today'],
    ['2025-06-16', 'tomorrow'],
    ['2025-07-15', 'in 30 days'],
  ])('describes a charge on %s as %s', async (nextChargeDate, relative) => {
    await renderListWith(makeSubscription({ name: 'Plan', nextChargeDate }));
    expect(within(rowFor('Plan')).getByText(/Next charge/)).toHaveTextContent(`(${relative})`);
  });

  it('prices each subscription in its own currency', async () => {
    await renderListWith(
      makeSubscription({ name: 'Euro plan', amountCents: 999, currency: 'EUR' }),
      makeSubscription({ name: 'Yen plan', amountCents: 150000, currency: 'JPY' }),
    );

    expect(within(rowFor('Euro plan')).getByText('€9.99')).toBeInTheDocument();
    expect(within(rowFor('Yen plan')).getByText('¥1,500')).toBeInTheDocument();
  });

  it.each([
    ['paused', 'Paused'],
    ['cancelled', 'Cancelled'],
  ] as const)('marks a %s subscription and shows no upcoming charge', async (status, label) => {
    await renderListWith(makeSubscription({ name: 'Gym', status }), netflix);
    const row = within(rowFor('Gym'));

    expect(row.getByRole('heading', { level: 2 })).toHaveTextContent(`Gym${label}`);
    expect(row.getByText('No upcoming charge')).toBeInTheDocument();
    expect(row.queryByText(/Next charge/)).not.toBeInTheDocument();
    expect(within(rowFor('Netflix')).queryByText('Active')).not.toBeInTheDocument();
  });

  it('counts the subscriptions', async () => {
    await renderListWith(netflix, spotify, office);
    expect(screen.getByText('3 subscriptions')).toHaveAttribute('role', 'status');
  });

  it('counts a single subscription in the singular', async () => {
    await renderListWith(netflix);
    expect(screen.getByText('1 subscription')).toBeInTheDocument();
  });

  it('links each row and the page to the form', async () => {
    await renderListWith(netflix);

    expect(screen.getByRole('link', { name: 'Edit Netflix' })).toHaveAttribute(
      'href',
      `/subscriptions/${netflix.id}`,
    );
    expect(screen.getByRole('link', { name: 'Add subscription' })).toHaveAttribute(
      'href',
      '/subscriptions/new',
    );
  });

  it('names every action after its subscription, starting with the words on the button', async () => {
    const paused = makeSubscription({ name: 'Gym', status: 'paused' });
    const cancelled = makeSubscription({ name: 'Hulu', status: 'cancelled' });
    await renderListWith(netflix, paused, cancelled);

    const actions = (name: string) => [
      ...within(rowFor(name)).getAllByRole('link'),
      ...within(rowFor(name)).getAllByRole('button'),
    ];
    const shown = (name: string) => actions(name).map((control) => control.textContent);
    const spoken = (name: string) =>
      actions(name).map((control) => control.getAttribute('aria-label'));

    expect(shown('Netflix')).toEqual(['Edit', 'Pause', 'Mark cancelled', 'Delete']);
    expect(spoken('Netflix')).toEqual([
      'Edit Netflix',
      'Pause Netflix',
      'Mark cancelled: Netflix',
      'Delete Netflix',
    ]);
    expect(shown('Gym')).toEqual(['Edit', 'Resume', 'Mark cancelled', 'Delete']);
    expect(spoken('Gym')).toEqual(['Edit Gym', 'Resume Gym', 'Mark cancelled: Gym', 'Delete Gym']);
    expect(shown('Hulu')).toEqual(['Edit', 'Reactivate', 'Delete']);
    expect(spoken('Hulu')).toEqual(['Edit Hulu', 'Reactivate Hulu', 'Delete Hulu']);

    // What is shown on each control is the start of what a screen reader says.
    for (const name of ['Netflix', 'Gym', 'Hulu']) {
      for (const control of actions(name)) {
        expect(control.textContent).not.toBe('');
        expect(control).toHaveAccessibleName(new RegExp(`^${control.textContent}`));
      }
    }
  });

  it('moves a charge date that has passed on to the next charge when the app opens', async () => {
    const overdue = makeSubscription({ name: 'Overdue', nextChargeDate: '2025-05-20' });
    await renderListWith(overdue);

    await waitFor(() =>
      expect(within(rowFor('Overdue')).getByText(/Next charge/)).toHaveTextContent(
        'Next charge Fri, Jun 20, 2025 (in 5 days)',
      ),
    );
    expect((await stored(overdue.id))?.nextChargeDate).toBe('2025-06-20');
  });
});

describe('search', () => {
  it('narrows the list as you type, by name', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'net');

    expect(listedNames()).toEqual(['Netflix']);
    expect(screen.getByText('1 of 3 subscriptions')).toBeInTheDocument();
  });

  it.each([
    ['the payment method', 'visa', ['Netflix']],
    ['the notes', 'family', ['Spotify']],
    ['the category', 'software', ['Microsoft 365']],
    ['any capitalisation', 'SPOT', ['Spotify']],
    ['several words', 'netflix visa', ['Netflix']],
  ])('finds subscriptions by %s', async (_label, query, expected) => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), query);

    expect(listedNames()).toEqual(expected);
  });

  it('says when nothing matches and offers the way back', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'hulu');

    expect(screen.getByText('No subscriptions match.')).toBeInTheDocument();
    expect(screen.getByText('0 of 3 subscriptions')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Subscriptions' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'show all subscriptions' }));

    expect(listedNames()).toHaveLength(3);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
  });

  it('shows everything again when the search is cleared', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);
    const search = screen.getByRole('searchbox', { name: 'Search' });

    await user.type(search, 'net');
    await user.clear(search);

    expect(listedNames()).toHaveLength(3);
    expect(screen.getByText('3 subscriptions')).toBeInTheDocument();
  });

  it('keeps every letter when typing quickly', async () => {
    const user = userEvent.setup({ delay: null });
    await renderListWith(netflix, spotify, office);
    const search = screen.getByRole('searchbox', { name: 'Search' });

    await user.type(search, 'microsoft 365');

    expect(search).toHaveValue('microsoft 365');
    expect(listedNames()).toEqual(['Microsoft 365']);
  });
});

describe('category filter', () => {
  it('offers every category, and all of them together', async () => {
    await renderListWith(netflix);
    const options = within(screen.getByRole('combobox', { name: 'Category' })).getAllByRole(
      'option',
    );

    expect(options.map((option) => option.textContent)).toEqual([
      'All categories',
      'Streaming',
      'Software',
      'Music',
      'News',
      'Cloud',
      'Fitness',
      'Gaming',
      'Utilities',
      'Insurance',
      'Other',
    ]);
  });

  it('shows only the chosen category', async () => {
    const user = userEvent.setup();
    const disney = makeSubscription({ name: 'Disney+', category: 'Streaming' });
    await renderListWith(netflix, spotify, office, disney);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Streaming');

    expect(listedNames().sort()).toEqual(['Disney+', 'Netflix']);
    expect(screen.getByText('2 of 4 subscriptions')).toBeInTheDocument();
  });

  it('works together with the search, and "Show all" clears both', async () => {
    const user = userEvent.setup();
    const disney = makeSubscription({ name: 'Disney+', category: 'Streaming' });
    await renderListWith(netflix, spotify, office, disney);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Streaming');
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'dis');
    expect(listedNames()).toEqual(['Disney+']);

    await user.click(screen.getByRole('button', { name: 'Show all' }));

    expect(listedNames()).toHaveLength(4);
    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('');
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument();
  });

  it('says when a category is empty', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Insurance');

    expect(screen.getByText('No subscriptions match.')).toBeInTheDocument();
  });
});

describe('sorting', () => {
  it('offers next charge, cost and name, starting with next charge', async () => {
    await renderListWith(netflix);
    const sort = screen.getByRole('combobox', { name: 'Sort by' });

    expect(
      within(sort)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Next charge', 'Cost', 'Name']);
    expect(sort).toHaveValue('nextCharge');
  });

  it('lists the soonest charge first to begin with', async () => {
    await renderListWith(netflix, spotify, office);
    expect(listedNames()).toEqual(['Spotify', 'Netflix', 'Microsoft 365']);
  });

  it('sorts by cost per month, most expensive first', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Cost');

    // 17.99 a month, 11.99 a month, and 129.99 a year is 10.83 a month.
    expect(listedNames()).toEqual(['Netflix', 'Spotify', 'Microsoft 365']);
  });

  it('sorts by name', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Name');

    expect(listedNames()).toEqual(['Microsoft 365', 'Netflix', 'Spotify']);
  });

  it('puts paused and cancelled subscriptions after the active ones', async () => {
    const user = userEvent.setup();
    const paused = makeSubscription({
      name: 'A paused plan',
      status: 'paused',
      amountCents: 99900,
      nextChargeDate: '2025-06-16',
    });
    await renderListWith(netflix, paused, spotify);

    expect(listedNames()).toEqual(['Spotify', 'Netflix', 'A paused plan']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Cost');
    expect(listedNames()).toEqual(['Netflix', 'Spotify', 'A paused plan']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Name');
    expect(listedNames()).toEqual(['A paused plan', 'Netflix', 'Spotify']);
  });

  it('keeps the sort order when the filters are cleared', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Name');
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'i');
    await user.click(screen.getByRole('button', { name: 'Show all' }));

    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('name');
    expect(listedNames()).toEqual(['Microsoft 365', 'Netflix', 'Spotify']);
  });
});

describe('the filters and the form', () => {
  it('are still set after opening a subscription and coming back', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify, office);
    // "o" is in "Microsoft 365" and "Spotify" but nowhere in the Netflix row.
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'o');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Name');
    expect(listedNames()).toEqual(['Microsoft 365', 'Spotify']);

    await user.click(screen.getByRole('link', { name: 'Edit Spotify' }));
    await screen.findByRole('form', { name: 'Edit subscription' });
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    await findSubscriptionList();

    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('o');
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('name');
    expect(listedNames()).toEqual(['Microsoft 365', 'Spotify']);
    expect(screen.getByText('2 of 3 subscriptions')).toBeInTheDocument();
  });
});

describe('pause, cancel and reactivate', () => {
  it('pauses an active subscription', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify);

    await user.click(screen.getByRole('button', { name: 'Pause Netflix' }));

    const row = within(rowFor('Netflix'));
    expect(await row.findByText('Paused')).toBeInTheDocument();
    expect(row.getByText('No upcoming charge')).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Resume Netflix' })).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Pause Netflix' })).not.toBeInTheDocument();
    expect(await screen.findByText('Netflix paused')).toBeInTheDocument();
    expect((await stored(netflix.id))?.status).toBe('paused');
    expect((await stored(spotify.id))?.status).toBe('active');
  });

  it('resumes a paused subscription, due on its next charge from today', async () => {
    const user = userEvent.setup();
    const paused = makeSubscription({
      name: 'Gym',
      status: 'paused',
      cycle: 'monthly',
      nextChargeDate: '2025-03-10',
    });
    await renderListWith(paused);

    await user.click(screen.getByRole('button', { name: 'Resume Gym' }));

    const row = within(rowFor('Gym'));
    expect(await row.findByText(/Next charge/)).toHaveTextContent(
      'Next charge Thu, Jul 10, 2025 (in 25 days)',
    );
    expect(row.queryByText('Paused')).not.toBeInTheDocument();
    expect(screen.getByText('Gym resumed')).toBeInTheDocument();
    expect(await stored(paused.id)).toMatchObject({
      status: 'active',
      nextChargeDate: '2025-07-10',
    });
  });

  it('marks a subscription as cancelled', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);

    await user.click(screen.getByRole('button', { name: 'Mark cancelled: Netflix' }));

    const row = within(rowFor('Netflix'));
    expect(await row.findByText('Cancelled')).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Reactivate Netflix' })).toBeInTheDocument();
    expect(row.queryByRole('button', { name: /cancelled/ })).not.toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Pause Netflix' })).not.toBeInTheDocument();
    expect(screen.getByText('Netflix marked as cancelled')).toBeInTheDocument();
    expect((await stored(netflix.id))?.status).toBe('cancelled');
  });

  it('can cancel a subscription that was paused', async () => {
    const user = userEvent.setup();
    const paused = makeSubscription({ name: 'Gym', status: 'paused' });
    await renderListWith(paused);

    await user.click(screen.getByRole('button', { name: 'Mark cancelled: Gym' }));

    expect(await within(rowFor('Gym')).findByText('Cancelled')).toBeInTheDocument();
    expect((await stored(paused.id))?.status).toBe('cancelled');
  });

  it('reactivates a cancelled subscription', async () => {
    const user = userEvent.setup();
    const cancelled = makeSubscription({ name: 'Hulu', status: 'cancelled' });
    await renderListWith(cancelled);

    await user.click(screen.getByRole('button', { name: 'Reactivate Hulu' }));

    expect(await screen.findByRole('button', { name: 'Pause Hulu' })).toBeInTheDocument();
    expect(screen.getByText('Hulu is active again')).toBeInTheDocument();
    expect((await stored(cancelled.id))?.status).toBe('active');
  });

  it('announces what happened through a status region that is always on the page', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);
    const regions = screen.getAllByRole('status');
    expect(regions.some((region) => region.textContent === '')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Pause Netflix' }));

    const message = await screen.findByText('Netflix paused');
    expect(message.closest('[role="status"]')).not.toBeNull();
  });

  it('says so when a change cannot be saved, and changes nothing', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);
    vi.spyOn(repository, 'setSubscriptionStatus').mockRejectedValue(new Error('disk full'));

    await user.click(screen.getByRole('button', { name: 'Pause Netflix' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not update Netflix. Try again.',
    );
    expect(screen.getByRole('button', { name: 'Pause Netflix' })).toBeInTheDocument();
    expect((await stored(netflix.id))?.status).toBe('active');
  });
});

describe('delete', () => {
  it('asks first, naming the subscription and saying what deleting does', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));

    const dialog = screen.getByRole('dialog', { name: 'Delete Netflix?' });
    expect(dialog).toHaveAccessibleDescription(/cannot be undone/);
    expect(dialog).toHaveAccessibleDescription(/does not cancel anything with the company/);
    expect(await db.subscriptions.count()).toBe(2);
  });

  it('deletes nothing when the answer is Cancel', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(listedNames()).toEqual(['Spotify', 'Netflix']);
    expect(await db.subscriptions.count()).toBe(2);
    expect(screen.getByRole('button', { name: 'Delete Netflix' })).toHaveFocus();
  });

  it('deletes the subscription, and only that one, when confirmed', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(listedNames()).toEqual(['Spotify']));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Netflix deleted')).toBeInTheDocument();
    expect(screen.getByText('1 subscription')).toBeInTheDocument();
    expect(await stored(netflix.id)).toBeUndefined();
    expect(await stored(spotify.id)).toEqual(spotify);
  });

  it('moves the keyboard focus to the page heading once the row is gone', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix, spotify);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(listedNames()).toEqual(['Spotify']));
    expect(screen.getByRole('heading', { level: 1, name: 'Subscriptions' })).toHaveFocus();
  });

  it('goes back to the empty state after the last one is deleted', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('region', { name: 'No subscriptions yet' })).toBeInTheDocument();
    expect(screen.getByText('Netflix deleted')).toBeInTheDocument();
  });

  it('says so when deleting fails, and keeps the subscription', async () => {
    const user = userEvent.setup();
    await renderListWith(netflix);
    vi.spyOn(repository, 'deleteSubscription').mockRejectedValue(new Error('disk full'));

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not delete Netflix. Try again.',
    );
    expect(listedNames()).toEqual(['Netflix']);
  });
});

describe('arriving with a message', () => {
  it('shows the message once', async () => {
    await db.subscriptions.add(netflix);
    renderApp({ pathname: '/subscriptions', state: { notice: 'Netflix added' } });
    await findSubscriptionList();

    expect(screen.getByText('Netflix added').closest('[role="status"]')).not.toBeNull();
  });

  it('takes the message out of the browser history, so Back and Reload do not repeat it', async () => {
    function HistoryState() {
      return <output aria-label="history state">{JSON.stringify(useLocation().state)}</output>;
    }
    await db.subscriptions.add(netflix);
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/subscriptions', state: { notice: 'Netflix added' } }]}
      >
        <AppRoutes />
        <HistoryState />
      </MemoryRouter>,
    );
    await findSubscriptionList();

    await waitFor(() => expect(screen.getByLabelText('history state')).toHaveTextContent('null'));
    // It is still on screen for this visit.
    expect(screen.getByText('Netflix added')).toBeInTheDocument();
  });

  it('replaces the message with the next thing that happens', async () => {
    const user = userEvent.setup();
    await db.subscriptions.add(netflix);
    renderApp({ pathname: '/subscriptions', state: { notice: 'Netflix added' } });
    await findSubscriptionList();

    await user.click(screen.getByRole('button', { name: 'Pause Netflix' }));

    expect(await screen.findByText('Netflix paused')).toBeInTheDocument();
    expect(screen.queryByText('Netflix added')).not.toBeInTheDocument();
  });
});

describe('when the subscriptions cannot be read', () => {
  it('says so instead of showing an empty list', async () => {
    vi.spyOn(repository, 'listSubscriptions').mockRejectedValue(new Error('no database'));
    renderApp('/subscriptions');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not read your subscriptions from this browser.',
    );
    expect(screen.queryByRole('region', { name: 'No subscriptions yet' })).not.toBeInTheDocument();
    expect(pageHeading()).toBe('Subscriptions');
  });
});
