import { Link } from 'react-router';
import { ComingSoon } from '../components/ComingSoon';
import { PlusIcon } from '../components/icons';
import { Page } from '../components/Page';
import { primaryButtonClass } from '../components/styles';

export function SubscriptionsPage() {
  return (
    <Page
      title="Subscriptions"
      description="Everything you pay for again and again, in one list."
      actions={
        <Link to="/subscriptions/new" className={primaryButtonClass}>
          <PlusIcon className="size-4" />
          Add subscription
        </Link>
      }
    >
      <ComingSoon
        features={[
          'Search, filter by category, and sort by next charge, cost or name',
          'Add, edit, pause, cancel or delete a subscription',
          'A price history that grows whenever an amount changes',
        ]}
      />
    </Page>
  );
}
