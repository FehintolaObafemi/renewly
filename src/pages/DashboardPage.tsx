import { Link } from 'react-router';
import { ComingSoon } from '../components/ComingSoon';
import { Page } from '../components/Page';
import { linkClass, mutedTextClass } from '../components/styles';

export function DashboardPage() {
  return (
    <Page title="Dashboard" description="What your subscriptions cost, and what renews next.">
      <ComingSoon
        features={[
          'Monthly and yearly totals in your own currency',
          'Every charge due in the next 30 days',
          'Spending by category',
          'A 12-month projection',
        ]}
      />
      <p className={`text-sm ${mutedTextClass}`}>
        New to Renewly?{' '}
        <Link to="/welcome" className={linkClass}>
          See the welcome page
        </Link>
      </p>
    </Page>
  );
}
