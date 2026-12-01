import { screen, waitFor, within, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db/db';
import { findSubscriptionList, freezeToday, listedNames, renderApp, rowFor } from './test/app';
import { resetDatabase } from './test/database';

/**
 * Acceptance criterion for M2: "CRUD survives reload". Everything here is done through the
 * screens, and a reload is simulated the way the browser does it: the whole app is thrown
 * away, the database connection is closed, and the app starts again from nothing.
 */
async function reload(view: RenderResult, path = '/subscriptions'): Promise<RenderResult> {
  view.unmount();
  db.close();
  await db.open();
  return renderApp(path);
}

async function addThroughTheForm(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  amount: string,
) {
  await user.click(screen.getByRole('link', { name: 'Add subscription' }));
  await screen.findByRole('form', { name: 'Add subscription' });
  await user.type(screen.getByRole('textbox', { name: 'Name' }), name);
  await user.type(screen.getByRole('textbox', { name: 'Amount' }), amount);
  await user.type(screen.getByLabelText('Next charge date'), '2025-07-04');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Streaming');
  await user.click(screen.getByRole('button', { name: 'Add subscription' }));
  await findSubscriptionList();
}

beforeEach(async () => {
  await resetDatabase();
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CRUD survives a reload', () => {
  it('create: a subscription added through the form is still there', async () => {
    const user = userEvent.setup();
    let view = renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });

    await addThroughTheForm(user, 'Netflix', '17.99');
    view = await reload(view);

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix']);
    expect(within(rowFor('Netflix')).getByText('$17.99')).toBeInTheDocument();
    expect(within(rowFor('Netflix')).getByText(/Next charge/)).toHaveTextContent(
      'Fri, Jul 4, 2025',
    );
    // The "added" message belonged to the visit before the reload.
    expect(screen.queryByText('Netflix added')).not.toBeInTheDocument();
    view.unmount();
  });

  it('read: the form opens with the saved values after a reload', async () => {
    const user = userEvent.setup();
    let view = renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });
    await addThroughTheForm(user, 'Netflix', '17.99');
    const [saved] = await db.subscriptions.toArray();

    view = await reload(view, `/subscriptions/${saved?.id}`);

    await screen.findByRole('form', { name: 'Edit subscription' });
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Netflix');
    expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveValue('17.99');
    expect(screen.getByLabelText('Next charge date')).toHaveValue('2025-07-04');
    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('Streaming');
    view.unmount();
  });

  it('update: an edit, and the price history it adds, are still there', async () => {
    const user = userEvent.setup();
    let view = renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });
    await addThroughTheForm(user, 'Netflix', '15.49');

    await user.click(screen.getByRole('link', { name: 'Edit Netflix' }));
    await screen.findByRole('form', { name: 'Edit subscription' });
    await user.clear(screen.getByRole('textbox', { name: 'Name' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Netflix Premium');
    await user.clear(screen.getByRole('textbox', { name: 'Amount' }));
    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '22.99');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await findSubscriptionList();

    view = await reload(view);

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix Premium']);
    expect(within(rowFor('Netflix Premium')).getByText('$22.99')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Edit Netflix Premium' }));
    const history = await screen.findByRole('region', { name: 'Price history' });
    expect(within(history).getByRole('listitem')).toHaveTextContent(
      '$15.49 until Sun, Jun 15, 2025',
    );
    view.unmount();
  });

  it('update: pausing and cancelling are still in effect', async () => {
    const user = userEvent.setup();
    let view = renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });
    await addThroughTheForm(user, 'Gym', '39');
    await addThroughTheForm(user, 'Hulu', '9.99');

    await user.click(screen.getByRole('button', { name: 'Pause Gym' }));
    await screen.findByRole('button', { name: 'Resume Gym' });
    await user.click(screen.getByRole('button', { name: 'Mark cancelled: Hulu' }));
    await screen.findByRole('button', { name: 'Reactivate Hulu' });

    view = await reload(view);

    await findSubscriptionList();
    expect(within(rowFor('Gym')).getByText('Paused')).toBeInTheDocument();
    expect(within(rowFor('Hulu')).getByText('Cancelled')).toBeInTheDocument();
    view.unmount();
  });

  it('delete: a deleted subscription does not come back', async () => {
    const user = userEvent.setup();
    let view = renderApp('/subscriptions');
    await screen.findByRole('region', { name: 'No subscriptions yet' });
    await addThroughTheForm(user, 'Netflix', '17.99');
    await addThroughTheForm(user, 'Hulu', '9.99');

    await user.click(screen.getByRole('button', { name: 'Delete Hulu' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(listedNames()).toEqual(['Netflix']));

    view = await reload(view);

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix']);
    expect(await db.subscriptions.count()).toBe(1);
    view.unmount();
  });

  it('the demo data is still there too', async () => {
    const user = userEvent.setup();
    let view = renderApp('/welcome');
    await user.click(screen.getByRole('button', { name: 'Load demo data' }));
    await findSubscriptionList();

    view = await reload(view);

    await findSubscriptionList();
    expect(listedNames()).toHaveLength(15);
    view.unmount();
  });
});
