import { useMemo } from 'react';
import { Link } from 'react-router';
import { CategoryBreakdown } from '../components/CategoryBreakdown';
import { PlusIcon } from '../components/icons';
import { Page } from '../components/Page';
import { SpendingProjection } from '../components/SpendingProjection';
import { ErrorMessage, LoadingMessage } from '../components/StateMessages';
import {
  cardClass,
  linkClass,
  mutedTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/styles';
import { SummaryFigures } from '../components/SummaryFigures';
import { UpcomingCharges } from '../components/UpcomingCharges';
import { useSettings } from '../hooks/useSettings';
import { useSubscriptions } from '../hooks/useSubscriptions';
import { useToday } from '../hooks/useToday';
import { buildDashboard, type DashboardSummary } from '../lib/dashboard';

const listFormat = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/** Says which subscriptions the figures leave out because their currency has no rate. */
function MissingRatesNotice({ summary }: { summary: DashboardSummary }) {
  const { missingRates, unconvertedCount, baseCurrency } = summary;
  if (unconvertedCount === 0) return null;
  const one = unconvertedCount === 1;

  return (
    <p
      role="note"
      className="rounded-lg border border-amber-700 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-100"
    >
      <strong className="font-semibold">
        {one
          ? '1 active subscription is not counted in these figures.'
          : `${unconvertedCount} active subscriptions are not counted in these figures.`}
      </strong>{' '}
      {one ? 'It is' : 'They are'} billed in {listFormat.format(missingRates)}, and there is no
      exchange rate to {baseCurrency} for {missingRates.length === 1 ? 'it' : 'them'} yet. Exchange
      rates will be entered in{' '}
      <Link to="/settings" className="rounded-sm font-medium underline underline-offset-4">
        Settings
      </Link>
      , which is still being built.
    </p>
  );
}

export function DashboardPage() {
  const subscriptions = useSubscriptions();
  const settings = useSettings();
  const today = useToday();

  const subscriptionList = subscriptions.status === 'ready' ? subscriptions.data : null;
  const savedSettings = settings.status === 'ready' ? settings.data : null;
  const summary = useMemo(
    () =>
      subscriptionList === null || savedSettings === null
        ? null
        : buildDashboard(subscriptionList, savedSettings, today),
    [subscriptionList, savedSettings, today],
  );

  function renderContent() {
    if (subscriptions.status === 'error' || settings.status === 'error') {
      return (
        <ErrorMessage>
          Could not read your subscriptions from this browser. Reload the page to try again.
        </ErrorMessage>
      );
    }
    if (summary === null || savedSettings === null) {
      return <LoadingMessage>Loading your dashboard…</LoadingMessage>;
    }

    if (summary.subscriptionCount === 0) {
      return (
        <section
          aria-label="No subscriptions yet"
          className={`${cardClass} border-dashed p-6 text-center md:p-10`}
        >
          <h2 className="text-base font-semibold">No subscriptions yet</h2>
          <p className={`mx-auto mt-1 max-w-md text-sm ${mutedTextClass}`}>
            Add what you pay for regularly and this page adds it up: the cost per month and per
            year, what renews next, and where the money goes.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link to="/subscriptions/new" className={primaryButtonClass}>
              Add your first subscription
            </Link>
            <Link to="/welcome" className={secondaryButtonClass}>
              Try it with demo data
            </Link>
          </div>
        </section>
      );
    }

    if (summary.activeCount === 0) {
      return (
        <>
          <SummaryFigures summary={summary} />
          <section
            aria-label="Nothing is active"
            className={`${cardClass} border-dashed p-6 text-center md:p-10`}
          >
            <h2 className="text-base font-semibold">Nothing is active</h2>
            <p className={`mx-auto mt-1 max-w-md text-sm ${mutedTextClass}`}>
              {summary.subscriptionCount === 1
                ? 'Your subscription is paused or cancelled, so nothing is due.'
                : `All ${summary.subscriptionCount} of your subscriptions are paused or cancelled, so nothing is due.`}{' '}
              Resume one from the{' '}
              <Link to="/subscriptions" className={linkClass}>
                list of subscriptions
              </Link>{' '}
              and it is counted here again.
            </p>
          </section>
        </>
      );
    }

    return (
      <>
        <SummaryFigures summary={summary} />
        <MissingRatesNotice summary={summary} />
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <UpcomingCharges upcoming={summary.upcoming} today={today} settings={savedSettings} />
          <CategoryBreakdown
            categories={summary.categories}
            monthlyCents={summary.monthlyCents}
            currency={summary.baseCurrency}
          />
        </div>
        <SpendingProjection months={summary.months} currency={summary.baseCurrency} />
      </>
    );
  }

  return (
    <Page
      title="Dashboard"
      description="What your subscriptions cost, and what renews next."
      actions={
        <Link to="/subscriptions/new" className={primaryButtonClass}>
          <PlusIcon className="size-4" />
          Add subscription
        </Link>
      }
    >
      {renderContent()}
    </Page>
  );
}
