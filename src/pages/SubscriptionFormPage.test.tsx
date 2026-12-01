import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, SETTINGS_KEY } from '../db/db';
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

const field = {
  name: () => screen.getByRole('textbox', { name: 'Name' }),
  amount: () => screen.getByRole('textbox', { name: 'Amount' }),
  currency: () => screen.getByRole('combobox', { name: 'Currency' }),
  cycle: () => screen.getByRole('combobox', { name: 'Billing cycle' }),
  intervalDays: () => screen.getByRole('textbox', { name: 'Days between charges' }),
  nextChargeDate: () => screen.getByLabelText('Next charge date'),
  startDate: () => screen.getByLabelText('Start date'),
  category: () => screen.getByRole('combobox', { name: 'Category' }),
  status: () => screen.getByRole('combobox', { name: 'Status' }),
  paymentLabel: () => screen.getByRole('textbox', { name: /^Payment method/ }),
  cancelUrl: () => screen.getByRole('textbox', { name: /^Cancel link/ }),
  trialEndsOn: () => screen.getByLabelText(/^Trial ends on/),
  usage: () => screen.getByRole('combobox', { name: /^How much you use it/ }),
  notes: () => screen.getByRole('textbox', { name: /^Notes/ }),
};

const addButton = () => screen.getByRole('button', { name: 'Add subscription' });
const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

async function openAddForm() {
  const view = renderApp('/subscriptions/new');
  await screen.findByRole('form', { name: 'Add subscription' });
  return view;
}

async function openEditForm(subscription: Subscription) {
  await db.subscriptions.add(subscription);
  const view = renderApp(`/subscriptions/${subscription.id}`);
  await screen.findByRole('form', { name: 'Edit subscription' });
  return view;
}

/** Fills in the four fields a new subscription cannot be saved without. */
async function fillRequiredFields(user: UserEvent, name = 'Netflix') {
  await user.type(field.name(), name);
  await user.type(field.amount(), '17.99');
  await user.type(field.nextChargeDate(), '2025-07-04');
  await user.selectOptions(field.category(), 'Streaming');
}

const allStored = () => db.subscriptions.toArray();

beforeEach(async () => {
  await resetDatabase();
  freezeToday(2025, 6, 15);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('adding a subscription', () => {
  it('starts empty, apart from a few sensible choices', async () => {
    await openAddForm();

    expect(pageHeading()).toBe('Add subscription');
    expect(field.name()).toHaveValue('');
    expect(field.amount()).toHaveValue('');
    expect(field.currency()).toHaveValue('USD');
    expect(field.cycle()).toHaveValue('monthly');
    expect(field.nextChargeDate()).toHaveValue('');
    expect(field.startDate()).toHaveValue('2025-06-15');
    expect(field.category()).toHaveValue('');
    expect(field.status()).toHaveValue('active');
    expect(field.usage()).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: 'Days between charges' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Price history' })).not.toBeInTheDocument();
  });

  it('offers every cycle, category, status and rating from the data model', async () => {
    await openAddForm();
    const options = (select: HTMLElement) =>
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent);

    expect(options(field.cycle())).toEqual(['Weekly', 'Monthly', 'Quarterly', 'Yearly', 'Custom']);
    expect(options(field.category())).toEqual([
      'Choose a category',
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
    expect(options(field.status())).toEqual(['Active', 'Paused', 'Cancelled']);
    expect(options(field.usage())).toEqual([
      'Not rated',
      '1 – Never',
      '2 – Rarely',
      '3 – Sometimes',
      '4 – Often',
      '5 – All the time',
    ]);
  });

  it('offers currencies by code and name', async () => {
    await openAddForm();
    const currency = within(field.currency());

    expect(currency.getByRole('option', { name: 'USD – US Dollar' })).toBeInTheDocument();
    expect(currency.getByRole('option', { name: 'EUR – Euro' })).toBeInTheDocument();
    expect(currency.getByRole('option', { name: 'NGN – Nigerian Naira' })).toBeInTheDocument();
  });

  it('starts in the base currency from the settings', async () => {
    await db.table('settings').put({ baseCurrency: 'EUR' }, SETTINGS_KEY);
    await openAddForm();

    expect(field.currency()).toHaveValue('EUR');
  });

  it('saves a subscription from just the required fields and shows it in the list', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await fillRequiredFields(user);
    await user.click(addButton());

    await findSubscriptionList();
    expect(pageHeading()).toBe('Subscriptions');
    expect(listedNames()).toEqual(['Netflix']);
    expect(screen.getByText('Netflix added')).toBeInTheDocument();

    const [saved, ...others] = await allStored();
    expect(others).toEqual([]);
    expect(saved).toEqual({
      id: saved?.id,
      name: 'Netflix',
      amountCents: 1799,
      currency: 'USD',
      cycle: 'monthly',
      nextChargeDate: '2025-07-04',
      startDate: '2025-06-15',
      category: 'Streaming',
      paymentLabel: '',
      cancelUrl: '',
      notes: '',
      status: 'active',
      priceHistory: [],
      createdAt: new Date(2025, 5, 15, 12).toISOString(),
      updatedAt: new Date(2025, 5, 15, 12).toISOString(),
    });
  });

  it('saves every field that was filled in', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await user.type(field.name(), 'The New York Times');
    await user.type(field.amount(), '25');
    await user.selectOptions(field.currency(), 'EUR');
    await user.selectOptions(field.cycle(), 'Custom');
    await user.type(field.intervalDays(), '28');
    await user.type(field.nextChargeDate(), '2025-06-21');
    await user.clear(field.startDate());
    await user.type(field.startDate(), '2023-12-09');
    await user.selectOptions(field.category(), 'News');
    await user.selectOptions(field.status(), 'Paused');
    await user.type(field.paymentLabel(), 'PayPal');
    await user.type(field.cancelUrl(), 'nytimes.com/account');
    await user.type(field.trialEndsOn(), '2025-06-21');
    await user.selectOptions(field.usage(), '3 – Sometimes');
    await user.type(field.notes(), 'Digital only');
    await user.click(addButton());

    await findSubscriptionList();
    const [saved] = await allStored();
    expect(saved).toMatchObject({
      name: 'The New York Times',
      amountCents: 2500,
      currency: 'EUR',
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-06-21',
      startDate: '2023-12-09',
      category: 'News',
      status: 'paused',
      paymentLabel: 'PayPal',
      cancelUrl: 'https://nytimes.com/account',
      trialEndsOn: '2025-06-21',
      usage: 3,
      notes: 'Digital only',
    });
  });

  it('accepts a comma as the decimal separator', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await fillRequiredFields(user);
    await user.clear(field.amount());
    await user.type(field.amount(), '9,5');
    await user.click(addButton());

    await findSubscriptionList();
    expect((await allStored())[0]?.amountCents).toBe(950);
  });

  it('moves a next charge date that has already passed on to the next charge', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await fillRequiredFields(user);
    await user.clear(field.nextChargeDate());
    await user.type(field.nextChargeDate(), '2025-05-04');
    await user.click(addButton());

    await findSubscriptionList();
    expect((await allStored())[0]?.nextChargeDate).toBe('2025-07-04');
    expect(within(rowFor('Netflix')).getByText(/Next charge/)).toHaveTextContent(
      'Fri, Jul 4, 2025',
    );
  });

  it('goes back to the list without saving when cancelled', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await user.type(field.name(), 'Netflix');
    await user.click(screen.getByRole('link', { name: 'Cancel' }));

    expect(await screen.findByRole('region', { name: 'No subscriptions yet' })).toBeInTheDocument();
    expect(await db.subscriptions.count()).toBe(0);
  });
});

describe('validation', () => {
  it('does not complain before the first attempt to save', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await user.type(field.amount(), 'lots');
    await user.tab();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field.amount()).toBeValid();
  });

  it('shows each problem next to its field, and saves nothing', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await user.click(addButton());

    expect(screen.getByRole('alert')).toHaveTextContent('Some fields need attention.');
    expect(field.name()).toBeInvalid();
    expect(field.name()).toHaveAccessibleDescription('Error: Enter a name');
    expect(field.amount()).toBeInvalid();
    expect(field.amount()).toHaveAccessibleDescription(
      'What you pay each time, such as 9.99. Error: Enter an amount',
    );
    expect(field.nextChargeDate()).toBeInvalid();
    expect(field.nextChargeDate()).toHaveAccessibleDescription(
      /Error: Choose the date of the next charge$/,
    );
    expect(field.category()).toBeInvalid();
    expect(field.category()).toHaveAccessibleDescription('Error: Choose a category');

    // Fields that are fine are left alone.
    expect(field.currency()).toBeValid();
    expect(field.startDate()).toBeValid();
    expect(field.notes()).toBeValid();

    expect(pageHeading()).toBe('Add subscription');
    expect(await db.subscriptions.count()).toBe(0);
  });

  it('moves the keyboard focus to the first field with a problem', async () => {
    const user = userEvent.setup();
    await openAddForm();

    await user.click(addButton());
    expect(field.name()).toHaveFocus();

    await user.type(field.name(), 'Netflix');
    await user.type(field.amount(), '17.99');
    await user.click(addButton());
    expect(field.nextChargeDate()).toHaveFocus();
  });

  it('clears each message as soon as its field is put right', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await user.click(addButton());

    await user.type(field.name(), 'N');
    expect(field.name()).toBeValid();
    expect(field.amount()).toBeInvalid();

    await user.type(field.amount(), '17.99');
    await user.type(field.nextChargeDate(), '2025-07-04');
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.selectOptions(field.category(), 'Streaming');
    expect(field.category()).toBeValid();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('brings a message back if the field goes wrong again', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);
    await user.clear(field.name());
    await user.click(addButton());
    expect(field.name()).toBeInvalid();

    await user.type(field.name(), 'Netflix');
    expect(field.name()).toBeValid();

    await user.clear(field.name());
    expect(field.name()).toHaveAccessibleDescription('Error: Enter a name');
  });

  it.each([
    ['abc', 'Enter an amount such as 9.99'],
    ['-5', 'Enter an amount such as 9.99'],
    ['1,234.56', 'Enter an amount such as 9.99'],
    ['9.999', 'Enter an amount such as 9.99'],
  ])('rejects the amount "%s"', async (amount, message) => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);

    await user.clear(field.amount());
    await user.type(field.amount(), amount);
    await user.click(addButton());

    expect(field.amount()).toHaveAccessibleDescription(new RegExp(`Error: ${message}$`));
    expect(await db.subscriptions.count()).toBe(0);
  });

  it('rejects a cancel link that is not a web address', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);

    await user.type(field.cancelUrl(), 'javascript:alert(1)');
    await user.click(addButton());

    expect(field.cancelUrl()).toHaveAccessibleDescription(
      /Error: Use a link that starts with http:\/\/ or https:\/\/$/,
    );
    expect(field.cancelUrl()).toHaveFocus();
    expect(await db.subscriptions.count()).toBe(0);
  });

  it('asks for the days between charges only for a custom cycle', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);

    await user.selectOptions(field.cycle(), 'Custom');
    await user.click(addButton());
    expect(field.intervalDays()).toBeInvalid();
    expect(field.intervalDays()).toHaveAccessibleDescription(
      /Error: Enter the number of days between charges$/,
    );

    await user.type(field.intervalDays(), '0');
    expect(field.intervalDays()).toHaveAccessibleDescription(
      /Error: Enter a whole number of days from 1 to 3660$/,
    );

    await user.selectOptions(field.cycle(), 'Yearly');
    expect(screen.queryByRole('textbox', { name: 'Days between charges' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(addButton());
    await findSubscriptionList();
    const [saved] = await allStored();
    expect(saved?.cycle).toBe('yearly');
    expect(saved).not.toHaveProperty('intervalDays');
  });

  it('keeps everything that was typed and says so when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(repository, 'addSubscription').mockRejectedValue(new Error('disk full'));
    await openAddForm();
    await fillRequiredFields(user);

    await user.click(addButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the subscription.');
    expect(field.name()).toHaveValue('Netflix');
    expect(field.amount()).toHaveValue('17.99');
    expect(addButton()).toBeEnabled();
    expect(pageHeading()).toBe('Add subscription');
  });

  it('saves only once however often the button is pressed', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);

    await user.dblClick(addButton());

    await findSubscriptionList();
    expect(await db.subscriptions.count()).toBe(1);
  });

  it('saves only once even if a second submission arrives before the screen has updated', async () => {
    const user = userEvent.setup();
    await openAddForm();
    await fillRequiredFields(user);
    const form = screen.getByRole('form', { name: 'Add subscription' });

    // Both submissions are handled before React re-renders, so the button is not yet disabled.
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    await findSubscriptionList();
    expect(await db.subscriptions.count()).toBe(1);
  });
});

describe('editing a subscription', () => {
  const netflix = makeSubscription({
    name: 'Netflix',
    amountCents: 1549,
    currency: 'USD',
    cycle: 'monthly',
    nextChargeDate: '2025-07-04',
    startDate: '2021-03-04',
    category: 'Streaming',
    paymentLabel: 'Visa ending 4242',
    cancelUrl: 'https://www.netflix.com/cancelplan',
    notes: 'Shared with family',
    usage: 4,
  });

  it('opens with everything that is stored', async () => {
    const nyt = makeSubscription({
      name: 'The New York Times',
      amountCents: 2500,
      currency: 'EUR',
      cycle: 'custom',
      intervalDays: 28,
      nextChargeDate: '2025-06-21',
      startDate: '2023-12-09',
      category: 'News',
      status: 'paused',
      paymentLabel: 'PayPal',
      cancelUrl: 'https://nytimes.com/account',
      trialEndsOn: '2025-06-21',
      usage: 3,
      notes: 'Digital only',
    });
    await openEditForm(nyt);

    expect(pageHeading()).toBe('Edit subscription');
    expect(field.name()).toHaveValue('The New York Times');
    expect(field.amount()).toHaveValue('25.00');
    expect(field.currency()).toHaveValue('EUR');
    expect(field.cycle()).toHaveValue('custom');
    expect(field.intervalDays()).toHaveValue('28');
    expect(field.nextChargeDate()).toHaveValue('2025-06-21');
    expect(field.startDate()).toHaveValue('2023-12-09');
    expect(field.category()).toHaveValue('News');
    expect(field.status()).toHaveValue('paused');
    expect(field.paymentLabel()).toHaveValue('PayPal');
    expect(field.cancelUrl()).toHaveValue('https://nytimes.com/account');
    expect(field.trialEndsOn()).toHaveValue('2025-06-21');
    expect(field.usage()).toHaveValue('3');
    expect(field.notes()).toHaveValue('Digital only');
  });

  it('saves the changes, keeping the id and the day it was created', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);

    await user.clear(field.name());
    await user.type(field.name(), 'Netflix Premium');
    await user.selectOptions(field.usage(), '5 – All the time');
    await user.click(saveButton());

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix Premium']);
    expect(screen.getByText('Netflix Premium saved')).toBeInTheDocument();
    expect(await allStored()).toEqual([
      {
        ...netflix,
        name: 'Netflix Premium',
        usage: 5,
        updatedAt: new Date(2025, 5, 15, 12).toISOString(),
      },
    ]);
  });

  it('saving without changing anything changes nothing but the time of the edit', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);

    await user.click(saveButton());

    await findSubscriptionList();
    expect(await allStored()).toEqual([
      { ...netflix, updatedAt: new Date(2025, 5, 15, 12).toISOString() },
    ]);
  });

  it('adds the old price to the price history when the amount changes', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);
    expect(screen.queryByRole('heading', { name: 'Price history' })).not.toBeInTheDocument();

    await user.clear(field.amount());
    await user.type(field.amount(), '17.99');
    await user.click(saveButton());

    await findSubscriptionList();
    expect(screen.getByText('$17.99')).toBeInTheDocument();
    const [saved] = await allStored();
    expect(saved?.amountCents).toBe(1799);
    expect(saved?.priceHistory).toEqual([{ date: '2025-06-15', amountCents: 1549 }]);

    // Opening it again shows the earlier price.
    await user.click(screen.getByRole('link', { name: 'Edit Netflix' }));
    const history = await screen.findByRole('region', { name: 'Price history' });
    expect(within(history).getAllByRole('listitem')).toHaveLength(1);
    expect(within(history).getByRole('listitem')).toHaveTextContent(
      '$15.49 until Sun, Jun 15, 2025',
    );
    expect(field.amount()).toHaveValue('17.99');
  });

  it('leaves the price history alone when the amount stays the same', async () => {
    const user = userEvent.setup();
    const withHistory = { ...netflix, priceHistory: [{ date: '2023-10-18', amountCents: 1399 }] };
    await openEditForm(withHistory);

    await user.type(field.notes(), '!');
    await user.click(saveButton());

    await findSubscriptionList();
    expect((await allStored())[0]?.priceHistory).toEqual([
      { date: '2023-10-18', amountCents: 1399 },
    ]);
  });

  it('lists earlier prices newest first, in the currency of the subscription', async () => {
    await openEditForm({
      ...netflix,
      currency: 'EUR',
      priceHistory: [
        { date: '2022-01-15', amountCents: 1299 },
        { date: '2023-10-18', amountCents: 1399 },
      ],
    });

    const history = screen.getByRole('region', { name: 'Price history' });
    expect(
      within(history)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['€13.99 until Wed, Oct 18, 2023', '€12.99 until Sat, Jan 15, 2022']);
  });

  it('can pause or cancel from the status field', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);

    await user.selectOptions(field.status(), 'Cancelled');
    await user.click(saveButton());

    await findSubscriptionList();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect((await allStored())[0]?.status).toBe('cancelled');
  });

  it('removes the interval when a custom cycle becomes a regular one', async () => {
    const user = userEvent.setup();
    const custom = makeSubscription({ name: 'Paper', cycle: 'custom', intervalDays: 28 });
    await openEditForm(custom);

    await user.selectOptions(field.cycle(), 'Weekly');
    await user.click(saveButton());

    await findSubscriptionList();
    const [saved] = await allStored();
    expect(saved?.cycle).toBe('weekly');
    expect(saved).not.toHaveProperty('intervalDays');
  });

  it('validates an edit just like a new subscription', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);

    await user.clear(field.name());
    await user.clear(field.amount());
    await user.click(saveButton());

    expect(field.name()).toHaveAccessibleDescription('Error: Enter a name');
    expect(field.amount()).toBeInvalid();
    expect(await allStored()).toEqual([netflix]);
  });

  it('goes back to the list without saving when cancelled', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);

    await user.clear(field.name());
    await user.type(field.name(), 'Changed my mind');
    await user.click(screen.getByRole('link', { name: 'Cancel' }));

    await findSubscriptionList();
    expect(listedNames()).toEqual(['Netflix']);
    expect(await allStored()).toEqual([netflix]);
  });

  it('keeps what is being typed when the stored subscription changes underneath', async () => {
    const user = userEvent.setup();
    await openEditForm(netflix);
    await user.clear(field.name());
    await user.type(field.name(), 'Half-typed');

    await act(() => db.subscriptions.update(netflix.id, { nextChargeDate: '2025-08-04' }));
    await waitFor(async () => expect((await allStored())[0]?.nextChargeDate).toBe('2025-08-04'));

    expect(field.name()).toHaveValue('Half-typed');
  });

  it('says so when the subscription does not exist', async () => {
    renderApp('/subscriptions/3f2b1c9e-8a4d-4e6f-9b1a-2c3d4e5f6a7b');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Subscription not found' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to subscriptions' })).toHaveAttribute(
      'href',
      '/subscriptions',
    );
    expect(document.title).toBe('Subscription not found · Renewly');
  });

  it('says so if the subscription is deleted while its form is open', async () => {
    await openEditForm(netflix);

    await act(() => db.subscriptions.delete(netflix.id));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Subscription not found' }),
    ).toBeInTheDocument();
  });

  it('says so when saving fails because the subscription has gone', async () => {
    const user = userEvent.setup();
    vi.spyOn(repository, 'updateSubscription').mockRejectedValue(
      new repository.SubscriptionNotFoundError(netflix.id),
    );
    await openEditForm(netflix);

    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the subscription.');
    expect(field.name()).toHaveValue('Netflix');
  });
});
