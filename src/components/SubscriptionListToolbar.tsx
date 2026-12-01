import { CATEGORIES } from '../lib/schemas';
import {
  isCategory,
  isSortOption,
  SORT_LABELS,
  SORT_OPTIONS,
  type ListFilters,
} from '../lib/subscriptionList';
import { Field } from './Field';
import { SearchIcon } from './icons';
import { inputClass } from './styles';

interface SubscriptionListToolbarProps {
  filters: ListFilters;
  /** Called with the filters as they should be after a change. */
  onChange: (filters: ListFilters) => void;
}

/** The search box, category filter and sort order above the list of subscriptions. */
export function SubscriptionListToolbar({ filters, onChange }: SubscriptionListToolbarProps) {
  return (
    <form
      role="search"
      aria-label="Find subscriptions"
      onSubmit={(event) => event.preventDefault()}
      className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-[minmax(0,1fr)_12rem_12rem]"
    >
      <Field label="Search" className="col-span-2 lg:col-span-1">
        {(control) => (
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
            <input
              {...control}
              type="search"
              autoComplete="off"
              placeholder="Name, payment method or notes"
              value={filters.query}
              onChange={(event) => onChange({ ...filters, query: event.target.value })}
              className={`${inputClass} pl-10`}
            />
          </div>
        )}
      </Field>

      <Field label="Category">
        {(control) => (
          <select
            {...control}
            value={filters.category ?? ''}
            onChange={(event) => {
              const { value } = event.target;
              onChange({ ...filters, category: isCategory(value) ? value : null });
            }}
            className={inputClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label="Sort by">
        {(control) => (
          <select
            {...control}
            value={filters.sort}
            onChange={(event) => {
              const { value } = event.target;
              if (isSortOption(value)) onChange({ ...filters, sort: value });
            }}
            className={inputClass}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {SORT_LABELS[option]}
              </option>
            ))}
          </select>
        )}
      </Field>
    </form>
  );
}
