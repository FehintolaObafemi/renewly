import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { currencyName, listCurrencies } from '../lib/currencies';
import { CYCLE_LABELS } from '../lib/cycles';
import { formatDate } from '../lib/dates';
import { STATUS_LABELS, USAGE_LABELS, USAGE_RATINGS } from '../lib/labels';
import { formatMoney } from '../lib/money';
import {
  CATEGORIES,
  CYCLES,
  MAX_INTERVAL_DAYS,
  STATUSES,
  type PriceHistoryEntry,
  type SubscriptionDraft,
} from '../lib/schemas';
import {
  parseSubscriptionForm,
  SUBSCRIPTION_FORM_FIELDS,
  type SubscriptionFormErrors,
  type SubscriptionFormField,
  type SubscriptionFormValues,
} from '../lib/subscriptionForm';
import { Field } from './Field';
import { ErrorMessage } from './StateMessages';
import {
  cardClass,
  inputClass,
  mutedTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './styles';

interface SubscriptionFormProps {
  mode: 'add' | 'edit';
  /** What the form starts with. Later changes to this prop are ignored: the form owns its values. */
  initialValues: SubscriptionFormValues;
  /** Earlier prices of the subscription being edited, oldest first. */
  priceHistory?: readonly PriceHistoryEntry[];
  /** Where the Cancel link goes. */
  cancelTo: string;
  /** Saves a valid draft. If it rejects, the form stays open and says that saving failed. */
  onSubmit: (draft: SubscriptionDraft) => Promise<void>;
}

/** The option with this value, so a <select> can be read without trusting its text blindly. */
function optionFor<T extends string>(options: readonly T[], value: string): T | undefined {
  return options.find((option) => option === value);
}

/**
 * The add/edit form for a subscription. Nothing is checked until the first attempt to save;
 * after that, messages update as the fields are corrected. Validation is done by
 * `parseSubscriptionForm`, which uses the same Zod schema that guards the database.
 */
export function SubscriptionForm({
  mode,
  initialValues,
  priceHistory = [],
  cancelTo,
  onSubmit,
}: SubscriptionFormProps) {
  const formId = useId();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<SubscriptionFormErrors>({});
  const [hasTriedToSave, setHasTriedToSave] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // True from the moment a save starts. Unlike the state above it is never out of date, so
  // a second press of the button can never start a second save.
  const saveStarted = useRef(false);

  const startingCurrency = initialValues.currency;
  const currencyOptions = useMemo(
    () =>
      listCurrencies(startingCurrency === '' ? [] : [startingCurrency]).map((code) => ({
        code,
        label: `${code} – ${currencyName(code)}`,
      })),
    [startingCurrency],
  );

  const idFor = (field: SubscriptionFormField) => `${formId}-${field}`;
  const hasErrors = Object.keys(errors).length > 0;

  function update<Field extends SubscriptionFormField>(
    field: Field,
    value: SubscriptionFormValues[Field],
  ) {
    const next = { ...values, [field]: value };
    setValues(next);
    if (hasTriedToSave) {
      const result = parseSubscriptionForm(next);
      setErrors(result.success ? {} : result.errors);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveStarted.current) return;
    setHasTriedToSave(true);
    setSaveFailed(false);

    const result = parseSubscriptionForm(values);
    if (!result.success) {
      setErrors(result.errors);
      const firstWithError = SUBSCRIPTION_FORM_FIELDS.find((field) => result.errors[field]);
      if (firstWithError) document.getElementById(idFor(firstWithError))?.focus();
      return;
    }

    setErrors({});
    saveStarted.current = true;
    setIsSaving(true);
    try {
      // After a successful save the form stays locked: the page is about to move on, and
      // unlocking it in the meantime would let the same subscription be added twice.
      await onSubmit(result.draft);
    } catch {
      saveStarted.current = false;
      setIsSaving(false);
      setSaveFailed(true);
    }
  }

  return (
    <form
      noValidate
      aria-label={mode === 'add' ? 'Add subscription' : 'Edit subscription'}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="space-y-6"
    >
      {hasErrors ? (
        <ErrorMessage>
          Some fields need attention. Fix the highlighted fields, then save again.
        </ErrorMessage>
      ) : null}
      {saveFailed ? (
        <ErrorMessage>
          Could not save the subscription. Nothing you typed was lost: try again.
        </ErrorMessage>
      ) : null}

      <section aria-labelledby={`${formId}-billing`} className={`${cardClass} p-5 md:p-6`}>
        <h2 id={`${formId}-billing`} className="text-base font-semibold">
          Billing
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <Field label="Name" id={idFor('name')} error={errors.name} className="md:col-span-2">
            {(control) => (
              <input
                {...control}
                type="text"
                autoComplete="off"
                value={values.name}
                onChange={(event) => update('name', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field
            label="Amount"
            id={idFor('amount')}
            hint={
              mode === 'edit'
                ? 'What you pay each time. If you change it, the old price is kept in the price history.'
                : 'What you pay each time, such as 9.99.'
            }
            error={errors.amount}
          >
            {(control) => (
              <input
                {...control}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={values.amount}
                onChange={(event) => update('amount', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field label="Currency" id={idFor('currency')} error={errors.currency}>
            {(control) => (
              <select
                {...control}
                value={values.currency}
                onChange={(event) => update('currency', event.target.value)}
                className={inputClass}
              >
                {currencyOptions.map(({ code, label }) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {/* A row of their own, so that showing the days box never shifts the fields below. */}
          <div className="grid gap-5 md:col-span-2 md:grid-cols-2">
            <Field label="Billing cycle" id={idFor('cycle')} error={errors.cycle}>
              {(control) => (
                <select
                  {...control}
                  value={values.cycle}
                  onChange={(event) => {
                    const cycle = optionFor(CYCLES, event.target.value);
                    if (cycle) update('cycle', cycle);
                  }}
                  className={inputClass}
                >
                  {CYCLES.map((cycle) => (
                    <option key={cycle} value={cycle}>
                      {CYCLE_LABELS[cycle]}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            {values.cycle === 'custom' ? (
              <Field
                label="Days between charges"
                id={idFor('intervalDays')}
                hint={`A whole number from 1 to ${MAX_INTERVAL_DAYS}, such as 28 for every four weeks.`}
                error={errors.intervalDays}
              >
                {(control) => (
                  <input
                    {...control}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={values.intervalDays}
                    onChange={(event) => update('intervalDays', event.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
            ) : null}
          </div>

          <Field
            label="Next charge date"
            id={idFor('nextChargeDate')}
            hint="A date that has already passed is moved on to the next charge."
            error={errors.nextChargeDate}
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={values.nextChargeDate}
                onChange={(event) => update('nextChargeDate', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field
            label="Start date"
            id={idFor('startDate')}
            hint="Roughly when you signed up."
            error={errors.startDate}
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={values.startDate}
                onChange={(event) => update('startDate', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field label="Category" id={idFor('category')} error={errors.category}>
            {(control) => (
              <select
                {...control}
                value={values.category}
                onChange={(event) =>
                  update('category', optionFor(CATEGORIES, event.target.value) ?? '')
                }
                className={inputClass}
              >
                <option value="">Choose a category</option>
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field label="Status" id={idFor('status')} error={errors.status}>
            {(control) => (
              <select
                {...control}
                value={values.status}
                onChange={(event) => {
                  const status = optionFor(STATUSES, event.target.value);
                  if (status) update('status', status);
                }}
                className={inputClass}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </section>

      <section aria-labelledby={`${formId}-details`} className={`${cardClass} p-5 md:p-6`}>
        <h2 id={`${formId}-details`} className="text-base font-semibold">
          Details
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <Field
            label="Payment method"
            id={idFor('paymentLabel')}
            hint="A short label such as “Visa ending 4242”. Never the full card number."
            error={errors.paymentLabel}
            optional
          >
            {(control) => (
              <input
                {...control}
                type="text"
                autoComplete="off"
                value={values.paymentLabel}
                onChange={(event) => update('paymentLabel', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field
            label="Cancel link"
            id={idFor('cancelUrl')}
            hint="The web page where you can cancel it."
            error={errors.cancelUrl}
            optional
          >
            {(control) => (
              <input
                {...control}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={values.cancelUrl}
                onChange={(event) => update('cancelUrl', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field
            label="Trial ends on"
            id={idFor('trialEndsOn')}
            hint="For a free trial: the day it ends."
            error={errors.trialEndsOn}
            optional
          >
            {(control) => (
              <input
                {...control}
                type="date"
                value={values.trialEndsOn}
                onChange={(event) => update('trialEndsOn', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>

          <Field
            label="How much you use it"
            id={idFor('usage')}
            hint="Helps to spot what is not worth its price."
            error={errors.usage}
            optional
          >
            {(control) => (
              <select
                {...control}
                value={values.usage}
                onChange={(event) => update('usage', event.target.value)}
                className={inputClass}
              >
                <option value="">Not rated</option>
                {USAGE_RATINGS.map((rating) => (
                  <option key={rating} value={String(rating)}>
                    {rating} – {USAGE_LABELS[rating]}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field
            label="Notes"
            id={idFor('notes')}
            error={errors.notes}
            className="md:col-span-2"
            optional
          >
            {(control) => (
              <textarea
                {...control}
                rows={3}
                value={values.notes}
                onChange={(event) => update('notes', event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
        </div>
      </section>

      {mode === 'edit' && priceHistory.length > 0 ? (
        <section aria-labelledby={`${formId}-history`} className={`${cardClass} p-5 md:p-6`}>
          <h2 id={`${formId}-history`} className="text-base font-semibold">
            Price history
          </h2>
          <p className={`mt-1 text-sm ${mutedTextClass}`}>What it cost before, newest first.</p>
          <ul className="mt-3 space-y-1 text-sm">
            {[...priceHistory].reverse().map((entry, index) => (
              <li key={`${entry.date}-${index}`}>
                <span className="font-medium tabular-nums">
                  {formatMoney(entry.amountCents, startingCurrency)}
                </span>{' '}
                until <time dateTime={entry.date}>{formatDate(entry.date)}</time>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={isSaving} className={primaryButtonClass}>
          {isSaving ? 'Saving…' : mode === 'add' ? 'Add subscription' : 'Save changes'}
        </button>
        <Link to={cancelTo} className={secondaryButtonClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
