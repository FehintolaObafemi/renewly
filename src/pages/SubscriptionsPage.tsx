import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PlusIcon } from '../components/icons';
import { Page } from '../components/Page';
import { useShellContext } from '../components/shellContext';
import { ErrorMessage, LoadingMessage, SuccessMessage } from '../components/StateMessages';
import {
  cardClass,
  linkClass,
  mutedTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/styles';
import { SubscriptionListToolbar } from '../components/SubscriptionListToolbar';
import { SubscriptionRow } from '../components/SubscriptionRow';
import { deleteSubscription, setSubscriptionStatus } from '../db/subscriptionRepository';
import { useSettings } from '../hooks/useSettings';
import { useSubscriptions } from '../hooks/useSubscriptions';
import { useToday } from '../hooks/useToday';
import { noticeFromState } from '../lib/navigationState';
import { defaultSettings, type Status, type Subscription } from '../lib/schemas';
import { DEFAULT_FILTERS, isFiltered, selectSubscriptions } from '../lib/subscriptionList';

/** Used for the moment before the saved settings have been read. */
const DEFAULT_SETTINGS = defaultSettings();

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

/** What to say after a status change. `from` is the status the subscription had before. */
function statusNotice(name: string, from: Status, to: Status): string {
  if (to === 'paused') return `${name} paused`;
  if (to === 'cancelled') return `${name} marked as cancelled`;
  return from === 'paused' ? `${name} resumed` : `${name} is active again`;
}

function countLabel(shown: number, total: number, filtered: boolean): string {
  const noun = total === 1 ? 'subscription' : 'subscriptions';
  return filtered ? `${shown} of ${total} ${noun}` : `${total} ${noun}`;
}

export function SubscriptionsPage() {
  const subscriptions = useSubscriptions();
  const settings = useSettings();
  const today = useToday();
  const location = useLocation();
  const navigate = useNavigate();
  const { listFilters: filters, setListFilters } = useShellContext();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [pendingDelete, setPendingDelete] = useState<Subscription | null>(null);

  // Another screen can send a message along ("Netflix added"). It is copied into this
  // screen's own state once, then removed from the browser history, so that Back and
  // Reload do not show it a second time.
  const arrivalNotice = noticeFromState(location.state);
  const [notice, setNotice] = useState<Notice | null>(() =>
    arrivalNotice === null ? null : { tone: 'success', text: arrivalNotice },
  );
  const { pathname, search } = location;
  useEffect(() => {
    if (arrivalNotice !== null) void navigate({ pathname, search }, { replace: true, state: null });
  }, [arrivalNotice, navigate, pathname, search]);

  const currencySettings = settings.status === 'ready' ? settings.data : DEFAULT_SETTINGS;

  async function changeStatus(subscription: Subscription, status: Status) {
    try {
      await setSubscriptionStatus(subscription.id, status);
      setNotice({
        tone: 'success',
        text: statusNotice(subscription.name, subscription.status, status),
      });
    } catch {
      setNotice({ tone: 'error', text: `Could not update ${subscription.name}. Try again.` });
    }
  }

  async function confirmDelete() {
    if (pendingDelete === null) return;
    const { id, name } = pendingDelete;
    setPendingDelete(null);
    try {
      await deleteSubscription(id);
      setNotice({ tone: 'success', text: `${name} deleted` });
      // The row, and the button that had the focus, are about to disappear.
      headingRef.current?.focus();
    } catch {
      setNotice({ tone: 'error', text: `Could not delete ${name}. Try again.` });
    }
  }

  function renderList() {
    if (subscriptions.status === 'loading') {
      return <LoadingMessage>Loading your subscriptions…</LoadingMessage>;
    }
    if (subscriptions.status === 'error') {
      return (
        <ErrorMessage>
          Could not read your subscriptions from this browser. Reload the page to try again.
        </ErrorMessage>
      );
    }

    const all = subscriptions.data;
    if (all.length === 0) {
      return (
        <section
          aria-label="No subscriptions yet"
          className={`${cardClass} border-dashed p-6 text-center md:p-10`}
        >
          <h2 className="text-base font-semibold">No subscriptions yet</h2>
          <p className={`mx-auto mt-1 max-w-md text-sm ${mutedTextClass}`}>
            Add the first thing you pay for regularly. Everything you enter stays in this browser.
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

    const shown = selectSubscriptions(all, filters, currencySettings);
    const filtered = isFiltered(filters);
    const showAll = () => setListFilters({ ...DEFAULT_FILTERS, sort: filters.sort });

    return (
      <>
        <SubscriptionListToolbar filters={filters} onChange={setListFilters} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <p role="status" className={mutedTextClass}>
            {countLabel(shown.length, all.length, filtered)}
          </p>
          {filtered && shown.length > 0 ? (
            <button type="button" onClick={showAll} className={linkClass}>
              Show all
            </button>
          ) : null}
        </div>
        {shown.length === 0 ? (
          <div className={`${cardClass} border-dashed p-6 text-center`}>
            <p className="font-medium">No subscriptions match.</p>
            <p className={`mt-1 text-sm ${mutedTextClass}`}>
              Try a different search or category, or{' '}
              <button type="button" onClick={showAll} className={linkClass}>
                show all subscriptions
              </button>
              .
            </p>
          </div>
        ) : (
          <ul aria-label="Subscriptions" className="space-y-3">
            {shown.map((subscription) => (
              <SubscriptionRow
                key={subscription.id}
                subscription={subscription}
                today={today}
                settings={currencySettings}
                onStatusChange={(target, status) => void changeStatus(target, status)}
                onDelete={setPendingDelete}
              />
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <Page
      title="Subscriptions"
      description="Everything you pay for again and again, in one list."
      headingRef={headingRef}
      actions={
        <Link to="/subscriptions/new" className={primaryButtonClass}>
          <PlusIcon className="size-4" />
          Add subscription
        </Link>
      }
    >
      {/* Always in the page, so that screen readers announce a message when it appears. */}
      <div role="status">
        {notice?.tone === 'success' ? <SuccessMessage>{notice.text}</SuccessMessage> : null}
      </div>
      {notice?.tone === 'error' ? <ErrorMessage>{notice.text}</ErrorMessage> : null}

      {renderList()}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.name ?? 'this subscription'}?`}
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      >
        This removes it from Renewly, along with its price history, and cannot be undone. It does
        not cancel anything with the company that charges you.
      </ConfirmDialog>
    </Page>
  );
}
