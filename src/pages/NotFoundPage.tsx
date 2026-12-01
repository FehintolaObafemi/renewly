import { Link } from 'react-router';
import { Page } from '../components/Page';
import { primaryButtonClass } from '../components/styles';

export function NotFoundPage() {
  return (
    <Page title="Page not found" description="There is nothing at this address.">
      <Link to="/" className={primaryButtonClass}>
        Go to the dashboard
      </Link>
    </Page>
  );
}
