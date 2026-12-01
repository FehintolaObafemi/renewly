import { Link, useParams } from 'react-router';
import { ComingSoon } from '../components/ComingSoon';
import { ArrowLeftIcon } from '../components/icons';
import { Page } from '../components/Page';
import { linkClass } from '../components/styles';

/** Serves both /subscriptions/new and /subscriptions/:id. */
export function SubscriptionFormPage() {
  const { id } = useParams();
  const isEditing = id !== undefined;

  return (
    <Page
      title={isEditing ? 'Edit subscription' : 'Add subscription'}
      description={
        isEditing
          ? 'Change the details of this subscription.'
          : 'Tell Renewly about something you pay for regularly.'
      }
    >
      <ComingSoon
        features={[
          'Name, amount, currency and billing cycle',
          'Next charge date, category and how you pay',
          'Cancel link, notes, trial end date and how much you use it',
        ]}
      />
      <Link to="/subscriptions" className={`inline-flex items-center gap-1.5 text-sm ${linkClass}`}>
        <ArrowLeftIcon className="size-4" />
        Back to subscriptions
      </Link>
    </Page>
  );
}
