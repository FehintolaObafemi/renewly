import { ComingSoon } from '../components/ComingSoon';
import { Page } from '../components/Page';

export function ImportPage() {
  return (
    <Page
      title="Import"
      description="Find recurring charges in a bank statement. The file never leaves your device."
    >
      <ComingSoon
        features={[
          'Upload a CSV statement and match up its columns',
          'Automatic detection of charges that repeat',
          'Review what was found and choose what to add',
        ]}
      />
    </Page>
  );
}
