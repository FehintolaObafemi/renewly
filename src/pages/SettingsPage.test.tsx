import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, SETTINGS_KEY } from '../db/db';
import { settingsSchema } from '../lib/schemas';
import { renderApp } from '../test/app';
import { resetDatabase } from '../test/database';
import { stubNotifications } from '../test/notifications';

beforeEach(resetDatabase);

const reminders = () => screen.getByRole('region', { name: 'Reminders' });
const status = () => within(reminders()).getByRole('status');
const turnOn = () => within(reminders()).getByRole('button', { name: 'Turn on notifications' });
const queryTurnOn = () =>
  within(reminders()).queryByRole('button', { name: 'Turn on notifications' });

describe('reminders', () => {
  it('says which charges Renewly reminds about', async () => {
    renderApp('/settings');

    expect(
      await within(reminders()).findByText(
        'Renewly reminds you of charges that are due in the next 3 days, in a note at the top of every screen.',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    [0, 'charges that are due today,'],
    [1, 'charges that are due today or tomorrow,'],
    [7, 'charges that are due in the next 7 days,'],
  ])('puts a reminder period of %i days into words', async (reminderDaysBefore, words) => {
    await db.settings.put(settingsSchema.parse({ reminderDaysBefore }), SETTINGS_KEY);
    renderApp('/settings');

    expect(await within(reminders()).findByText(new RegExp(words))).toBeInTheDocument();
  });

  it('still says what else is coming to this screen', () => {
    renderApp('/settings');

    const comingSoon = screen.getByRole('region', { name: 'Coming soon' });
    expect(within(comingSoon).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('notifications', () => {
  it('offers to turn them on when nobody has been asked yet', () => {
    stubNotifications('default');
    renderApp('/settings');

    expect(status()).toHaveTextContent('Notifications are off.');
    expect(reminders()).toHaveTextContent('Your browser will ask you to allow it.');
    expect(turnOn()).toBeEnabled();
  });

  it('asks the browser only when the button is pressed', async () => {
    const user = userEvent.setup();
    const browser = stubNotifications('default', { answer: 'granted' });
    renderApp('/settings');
    expect(browser.requests).toBe(0);

    await user.click(turnOn());

    expect(browser.requests).toBe(1);
  });

  it('says that they are on once permission is given, and how to stop them', async () => {
    const user = userEvent.setup();
    stubNotifications('default', { answer: 'granted' });
    renderApp('/settings');

    await user.click(turnOn());

    await waitFor(() => expect(status()).toHaveTextContent('Notifications are on.'));
    expect(reminders()).toHaveTextContent('You get one notification per charge');
    expect(reminders()).toHaveTextContent(
      'To stop them, block notifications for this site in your browser’s settings.',
    );
    expect(queryTurnOn()).not.toBeInTheDocument();
  });

  it('says that they are blocked when permission is refused, and what to do about it', async () => {
    const user = userEvent.setup();
    stubNotifications('default', { answer: 'denied' });
    renderApp('/settings');

    await user.click(turnOn());

    await waitFor(() => expect(status()).toHaveTextContent('Notifications are blocked.'));
    expect(reminders()).toHaveTextContent(
      'To get them, allow notifications for this site in your browser’s settings, then come back here.',
    );
    expect(queryTurnOn()).not.toBeInTheDocument();
  });

  it('leaves the offer standing when the question is closed without an answer', async () => {
    const user = userEvent.setup();
    const browser = stubNotifications('default', { answer: 'default' });
    renderApp('/settings');

    await user.click(turnOn());

    await waitFor(() => expect(browser.requests).toBe(1));
    expect(status()).toHaveTextContent('Notifications are off.');
    expect(turnOn()).toBeEnabled();
  });

  it('cannot be asked twice while the browser is still waiting for the answer', async () => {
    const user = userEvent.setup();
    // The browser shows its question and the person takes their time.
    let answer: (permission: NotificationPermission) => void = () => undefined;
    const browser = stubNotifications('default');
    Notification.requestPermission = () => {
      browser.requests += 1;
      return new Promise<NotificationPermission>((resolve) => {
        answer = resolve;
      });
    };
    renderApp('/settings');

    await user.click(turnOn());
    expect(turnOn()).toBeDisabled();
    await user.click(turnOn());
    expect(browser.requests).toBe(1);

    browser.setPermission('granted');
    answer('granted');
    await waitFor(() => expect(status()).toHaveTextContent('Notifications are on.'));
  });

  it('shows that they are on when permission was given on an earlier visit', () => {
    stubNotifications('granted');
    renderApp('/settings');

    expect(status()).toHaveTextContent('Notifications are on.');
    expect(queryTurnOn()).not.toBeInTheDocument();
  });

  it('shows that they are blocked, without a button that could do nothing', () => {
    stubNotifications('denied');
    renderApp('/settings');

    expect(status()).toHaveTextContent('Notifications are blocked.');
    expect(reminders()).toHaveTextContent('The reminder inside Renewly works all the same.');
    expect(queryTurnOn()).not.toBeInTheDocument();
  });

  it('says so in a browser that cannot show notifications', () => {
    renderApp('/settings');

    expect(status()).toHaveTextContent('This browser cannot show notifications.');
    expect(reminders()).toHaveTextContent('The reminder inside Renewly works all the same.');
    expect(queryTurnOn()).not.toBeInTheDocument();
  });

  it('notices when the permission is changed in the browser while the screen is open', async () => {
    const browser = stubNotifications('granted');
    renderApp('/settings');
    expect(status()).toHaveTextContent('Notifications are on.');

    browser.setPermission('denied');
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(status()).toHaveTextContent('Notifications are blocked.'));
  });

  it('can be turned on with the keyboard, which then rests on the answer', async () => {
    const user = userEvent.setup();
    stubNotifications('default', { answer: 'granted' });
    renderApp('/settings');

    turnOn().focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(status()).toHaveTextContent('Notifications are on.'));
    // The button is gone, so the focus moves to what took its place.
    expect(status()).toHaveFocus();
  });

  it('leaves the keyboard on the button when there was no answer', async () => {
    const user = userEvent.setup();
    const browser = stubNotifications('default', { answer: 'default' });
    renderApp('/settings');

    turnOn().focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(browser.requests).toBe(1));
    await waitFor(() => expect(turnOn()).toBeEnabled());
    expect(turnOn()).toHaveFocus();
  });
});
