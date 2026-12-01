import { ComingSoon } from '../components/ComingSoon';
import { Page } from '../components/Page';

export function InsightsPage() {
  return (
    <Page title="Insights" description="What to cancel, and what quietly got more expensive.">
      <ComingSoon
        features={[
          'How much you could save in a year',
          'Price increases',
          'Free trials that are about to end',
          'Subscriptions you rarely use, and ones that overlap',
        ]}
      />
    </Page>
  );
}
