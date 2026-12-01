import { ComingSoon } from '../components/ComingSoon';
import { Page } from '../components/Page';

export function CalendarPage() {
  return (
    <Page title="Calendar" description="Every upcoming charge, laid out month by month.">
      <ComingSoon
        features={[
          'A month grid of charges, with the details for any day',
          'Export to your own calendar app (.ics), for one subscription or all of them',
          'A reminder a few days before each charge',
        ]}
      />
    </Page>
  );
}
