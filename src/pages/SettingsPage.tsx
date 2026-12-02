import { ComingSoon } from '../components/ComingSoon';
import { Page } from '../components/Page';
import { ReminderSettings } from '../components/ReminderSettings';

export function SettingsPage() {
  return (
    <Page title="Settings" description="Currency, reminders, appearance and your data.">
      <ReminderSettings />
      <ComingSoon
        features={[
          'Your base currency and exchange rates you enter yourself',
          'How many days ahead to be reminded, and a light or dark theme',
          'Export a backup, restore one, or erase everything',
        ]}
      />
    </Page>
  );
}
