import { normalizeSubscription, type CurrencySettings } from './normalize';
import { CATEGORIES, type Category, type Subscription } from './schemas';

export const SORT_OPTIONS = ['nextCharge', 'cost', 'name'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const SORT_LABELS: Record<SortOption, string> = {
  nextCharge: 'Next charge',
  cost: 'Cost',
  name: 'Name',
};

export const DEFAULT_SORT: SortOption = 'nextCharge';

/** What the list is narrowed down to and how it is ordered. */
export interface ListFilters {
  /** Free text to look for. Empty matches everything. */
  query: string;
  /** Show only this category, or every category when null. */
  category: Category | null;
  sort: SortOption;
}

export const DEFAULT_FILTERS: ListFilters = { query: '', category: null, sort: DEFAULT_SORT };

export function isCategory(value: unknown): value is Category {
  return CATEGORIES.some((category) => category === value);
}

export function isSortOption(value: unknown): value is SortOption {
  return SORT_OPTIONS.some((option) => option === value);
}

/** Lower case, without accents, so "Pokémon" is found by typing "pokemon". */
function simplify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * True when every word of `query` appears somewhere in the subscription's name, category,
 * payment label or notes. Case and accents are ignored. An empty query matches everything.
 */
export function matchesSearch(subscription: Subscription, query: string): boolean {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = simplify(
    [subscription.name, subscription.category, subscription.paymentLabel, subscription.notes].join(
      '\n',
    ),
  );
  return words.every((word) => haystack.includes(word));
}

const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

type Comparator = (a: Subscription, b: Subscription) => number;

/** A to Z, ignoring case and accents. The id settles ties so the order never flickers. */
const byName: Comparator = (a, b) =>
  nameCollator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Active subscriptions first: the others have no upcoming charge and cost nothing now. */
const activeFirst: Comparator = (a, b) =>
  Number(a.status !== 'active') - Number(b.status !== 'active');

/**
 * What a subscription costs per month, for comparing one with another: in the base
 * currency when a rate is known, otherwise in its own currency as the best guess left.
 */
function comparableMonthlyCost(subscription: Subscription, settings: CurrencySettings): number {
  const cost = normalizeSubscription(subscription, settings);
  return cost.monthlyBaseCents ?? cost.monthlyCents;
}

/**
 * A sorted copy of the list.
 * - `nextCharge`: soonest charge first. Paused and cancelled ones come last.
 * - `cost`: most expensive per month first. Paused and cancelled ones come last.
 * - `name`: A to Z, whatever the status.
 */
export function sortSubscriptions(
  subscriptions: readonly Subscription[],
  sort: SortOption,
  settings: CurrencySettings,
): Subscription[] {
  const sorted = [...subscriptions];
  switch (sort) {
    case 'name':
      return sorted.sort(byName);
    case 'nextCharge':
      return sorted.sort(
        (a, b) =>
          activeFirst(a, b) ||
          (a.status === 'active' ? a.nextChargeDate.localeCompare(b.nextChargeDate) : 0) ||
          byName(a, b),
      );
    case 'cost': {
      const costs = new Map(
        sorted.map((subscription) => [
          subscription.id,
          comparableMonthlyCost(subscription, settings),
        ]),
      );
      const costOf = (subscription: Subscription) => costs.get(subscription.id) ?? 0;
      return sorted.sort((a, b) => activeFirst(a, b) || costOf(b) - costOf(a) || byName(a, b));
    }
  }
}

/** The subscriptions that match the search text and the category, in their given order. */
export function filterSubscriptions(
  subscriptions: readonly Subscription[],
  filters: Pick<ListFilters, 'query' | 'category'>,
): Subscription[] {
  return subscriptions.filter(
    (subscription) =>
      (filters.category === null || subscription.category === filters.category) &&
      matchesSearch(subscription, filters.query),
  );
}

/** The list as shown on screen: filtered, then sorted. */
export function selectSubscriptions(
  subscriptions: readonly Subscription[],
  filters: ListFilters,
  settings: CurrencySettings,
): Subscription[] {
  return sortSubscriptions(filterSubscriptions(subscriptions, filters), filters.sort, settings);
}

/** True when the list is narrowed down by a search or a category. */
export function isFiltered(filters: ListFilters): boolean {
  return filters.query.trim() !== '' || filters.category !== null;
}
