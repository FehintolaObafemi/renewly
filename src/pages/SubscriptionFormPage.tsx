import { Link, useNavigate, useParams } from 'react-router';
import { Page } from '../components/Page';
import { ErrorMessage, LoadingMessage } from '../components/StateMessages';
import { primaryButtonClass } from '../components/styles';
import { SubscriptionForm } from '../components/SubscriptionForm';
import { addSubscription, updateSubscription } from '../db/subscriptionRepository';
import { useSettings } from '../hooks/useSettings';
import { useSubscription } from '../hooks/useSubscriptions';
import { useToday } from '../hooks/useToday';
import { noticeState } from '../lib/navigationState';
import { defaultSettings } from '../lib/schemas';
import { emptySubscriptionForm, subscriptionToForm } from '../lib/subscriptionForm';

/** Serves both /subscriptions/new and /subscriptions/:id. */
export function SubscriptionFormPage() {
  const { id } = useParams();
  // The key gives every subscription its own form, so one never shows another's values.
  return id === undefined ? <AddSubscriptionPage /> : <EditSubscriptionPage key={id} id={id} />;
}

const LIST_PATH = '/subscriptions';

/** Goes back to the list, which then shows `notice`. */
function useReturnToList() {
  const navigate = useNavigate();
  return (notice: string) => {
    void navigate(LIST_PATH, { state: noticeState(notice) });
  };
}

function AddSubscriptionPage() {
  const settings = useSettings();
  const today = useToday();
  const returnWithNotice = useReturnToList();
  const title = 'Add subscription';

  if (settings.status === 'loading') {
    return (
      <Page title={title}>
        <LoadingMessage />
      </Page>
    );
  }

  // New subscriptions start in the base currency. If the settings cannot be read, the form
  // still works with the default.
  const { baseCurrency } = settings.status === 'ready' ? settings.data : defaultSettings();

  return (
    <Page title={title} description="Tell Renewly about something you pay for regularly.">
      <SubscriptionForm
        mode="add"
        initialValues={emptySubscriptionForm({ currency: baseCurrency, startDate: today })}
        cancelTo={LIST_PATH}
        onSubmit={async (draft) => {
          const added = await addSubscription(draft);
          returnWithNotice(`${added.name} added`);
        }}
      />
    </Page>
  );
}

function EditSubscriptionPage({ id }: { id: string }) {
  const subscription = useSubscription(id);
  const returnWithNotice = useReturnToList();
  const title = 'Edit subscription';

  if (subscription.status === 'loading') {
    return (
      <Page title={title}>
        <LoadingMessage />
      </Page>
    );
  }

  if (subscription.status === 'error') {
    return (
      <Page title={title}>
        <ErrorMessage>Could not open this subscription. Reload the page to try again.</ErrorMessage>
      </Page>
    );
  }

  const stored = subscription.data;
  if (stored === null) {
    return (
      <Page
        title="Subscription not found"
        description="There is no subscription at this address. It may have been deleted."
      >
        <Link to={LIST_PATH} className={primaryButtonClass}>
          Back to subscriptions
        </Link>
      </Page>
    );
  }

  return (
    <Page title={title} description={stored.name}>
      <SubscriptionForm
        mode="edit"
        initialValues={subscriptionToForm(stored)}
        priceHistory={stored.priceHistory}
        cancelTo={LIST_PATH}
        onSubmit={async (draft) => {
          const saved = await updateSubscription(id, draft);
          returnWithNotice(`${saved.name} saved`);
        }}
      />
    </Page>
  );
}
