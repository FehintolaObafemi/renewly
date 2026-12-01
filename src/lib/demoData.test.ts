import { describe, expect, it } from 'vitest';
import { setTimeZone, TIME_ZONES } from '../test/timeZones';
import { daysBetween } from './dates';
import { buildDemoSubscriptions, DEMO_SUBSCRIPTION_COUNT } from './demoData';
import { normalize } from './normalize';
import { rollForward } from './rollForward';
import { CATEGORIES, CYCLES, subscriptionSchema } from './schemas';

const TODAY = '2025-06-15';
const NOW = new Date(2025, 5, 15, 12, 0, 0);
const demo = buildDemoSubscriptions(TODAY, 'USD', NOW);

describe('buildDemoSubscriptions', () => {
  it('builds exactly 15 subscriptions', () => {
    expect(demo).toHaveLength(15);
    expect(DEMO_SUBSCRIPTION_COUNT).toBe(15);
  });

  it('builds only valid subscriptions, exactly as the schema would store them', () => {
    for (const subscription of demo) {
      expect(subscriptionSchema.parse(subscription)).toEqual(subscription);
    }
  });

  it('gives each one a different name and a fixed id', () => {
    expect(new Set(demo.map(({ name }) => name)).size).toBe(15);
    expect(new Set(demo.map(({ id }) => id)).size).toBe(15);

    const again = buildDemoSubscriptions('2026-01-01', 'EUR', new Date(2026, 0, 1, 9));
    expect(again.map(({ id }) => id)).toEqual(demo.map(({ id }) => id));
  });

  it('is the same every time for the same day', () => {
    expect(buildDemoSubscriptions(TODAY, 'USD', NOW)).toEqual(demo);
  });

  it('covers every category and every billing cycle', () => {
    expect(new Set(demo.map(({ category }) => category))).toEqual(new Set(CATEGORIES));
    expect(new Set(demo.map(({ cycle }) => cycle))).toEqual(new Set(CYCLES));
  });

  it('prices everything in the currency it is given', () => {
    expect(demo.every(({ currency }) => currency === 'USD')).toBe(true);
    const inEuros = buildDemoSubscriptions(TODAY, 'EUR', NOW);
    expect(inEuros.every(({ currency }) => currency === 'EUR')).toBe(true);
    expect(inEuros.map(({ amountCents }) => amountCents)).toEqual(
      demo.map(({ amountCents }) => amountCents),
    );
  });

  it('is mostly active, with one paused and one cancelled subscription', () => {
    const count = (status: string) => demo.filter((s) => s.status === status).length;
    expect([count('active'), count('paused'), count('cancelled')]).toEqual([13, 1, 1]);
  });

  it('has every charge still to come, the active ones within the next ten weeks', () => {
    for (const subscription of demo) {
      const days = daysBetween(TODAY, subscription.nextChargeDate);
      expect(days, subscription.name).toBeGreaterThan(0);
      if (subscription.status === 'active') expect(days, subscription.name).toBeLessThanOrEqual(70);
      // Nothing for the app to move on: the dates are already current.
      expect(rollForward(subscription, TODAY)).toBe(subscription.nextChargeDate);
    }
  });

  it('spreads the charges out rather than bunching them on one day', () => {
    const active = demo.filter(({ status }) => status === 'active');
    expect(new Set(active.map(({ nextChargeDate }) => nextChargeDate)).size).toBeGreaterThanOrEqual(
      10,
    );
  });

  it('started every subscription in the past', () => {
    for (const subscription of demo) {
      expect(daysBetween(subscription.startDate, TODAY), subscription.name).toBeGreaterThan(0);
    }
  });

  it('keeps the billing day of month-based plans the same as the day they started', () => {
    for (const subscription of demo) {
      if (subscription.cycle === 'custom' || subscription.cycle === 'weekly') continue;
      const [startDay, nextDay] = [subscription.startDate, subscription.nextChargeDate].map(
        (date) => Number(date.slice(8)),
      );
      expect(startDay, subscription.name).toBe(nextDay);
    }
  });

  it('includes a free trial that ends within a week, on the day of the first charge', () => {
    const trials = demo.filter(({ trialEndsOn }) => trialEndsOn !== undefined);
    expect(trials).toHaveLength(1);
    const [trial] = trials;
    expect(daysBetween(TODAY, trial?.trialEndsOn ?? '')).toBe(5);
    expect(trial?.nextChargeDate).toBe(trial?.trialEndsOn);
    expect(trial?.status).toBe('active');
  });

  it('includes price rises, each recorded after the start and before today, oldest first', () => {
    const withHistory = demo.filter(({ priceHistory }) => priceHistory.length > 0);
    expect(withHistory.length).toBeGreaterThanOrEqual(3);

    for (const subscription of withHistory) {
      const dates = subscription.priceHistory.map(({ date }) => date);
      expect(dates, subscription.name).toEqual([...dates].sort());
      for (const date of dates) {
        expect(date > subscription.startDate, subscription.name).toBe(true);
        expect(date < TODAY, subscription.name).toBe(true);
      }
      const prices = [
        ...subscription.priceHistory.map(({ amountCents }) => amountCents),
        subscription.amountCents,
      ];
      expect(prices, subscription.name).toEqual([...prices].sort((a, b) => a - b));
      expect(new Set(prices).size, subscription.name).toBe(prices.length);
    }
  });

  it('includes overlap and little-used plans for the insights to find later', () => {
    const active = demo.filter(({ status }) => status === 'active');
    const perCategory = new Map<string, number>();
    for (const { category } of active)
      perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
    expect(perCategory.get('Music')).toBe(2);
    expect(perCategory.get('Streaming')).toBe(2);

    const rarelyUsed = active.filter(({ usage }) => usage !== undefined && usage <= 2);
    expect(rarelyUsed.length).toBeGreaterThanOrEqual(3);
  });

  it('only links to real-looking https pages', () => {
    const links = demo.map(({ cancelUrl }) => cancelUrl).filter((url) => url !== '');
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) expect(new URL(link).protocol).toBe('https:');
  });

  it('adds up to a believable monthly bill', () => {
    const { totals, missingRates, items } = normalize(demo, {
      baseCurrency: 'USD',
      exchangeRates: {},
    });
    expect(items).toHaveLength(13);
    expect(missingRates).toEqual([]);
    // Worked out by hand from the 13 active plans: 239.29 a month, 2,871.55 a year.
    expect(totals).toEqual({ monthlyCents: 23929, yearlyCents: 287155 });
  });

  it('stamps every subscription with the moment it was created', () => {
    for (const subscription of demo) {
      expect(subscription.createdAt).toBe(NOW.toISOString());
      expect(subscription.updatedAt).toBe(NOW.toISOString());
    }
  });

  it('moves with the calendar: a later day gives later dates, the same distance apart', () => {
    const later = buildDemoSubscriptions('2025-06-25', 'USD', NOW);
    later.forEach((subscription, index) => {
      expect(daysBetween(demo[index]?.nextChargeDate ?? '', subscription.nextChargeDate)).toBe(10);
    });
  });

  it.each(['2024-02-29', '2025-01-31', '2025-12-31', '2026-03-30'])(
    'builds valid, current data when today is %s',
    (today) => {
      const built = buildDemoSubscriptions(today, 'USD', NOW);
      expect(built).toHaveLength(15);
      for (const subscription of built) {
        expect(subscription.nextChargeDate > today, subscription.name).toBe(true);
        expect(subscription.startDate < today, subscription.name).toBe(true);
        expect(rollForward(subscription, today)).toBe(subscription.nextChargeDate);
      }
    },
  );

  it.each(TIME_ZONES)('builds the same dates in the %s time zone', (timeZone) => {
    setTimeZone(timeZone);
    const built = buildDemoSubscriptions(TODAY, 'USD', NOW);
    expect(built.map(({ nextChargeDate, startDate }) => [nextChargeDate, startDate])).toEqual(
      demo.map(({ nextChargeDate, startDate }) => [nextChargeDate, startDate]),
    );
  });
});
