import { HashRouter, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { useTheme } from './hooks/useTheme';
import { CalendarPage } from './pages/CalendarPage';
import { DashboardPage } from './pages/DashboardPage';
import { ImportPage } from './pages/ImportPage';
import { InsightsPage } from './pages/InsightsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionFormPage } from './pages/SubscriptionFormPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { WelcomePage } from './pages/WelcomePage';

/** Every screen in the app. Exported without a router so tests can supply their own. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/welcome" element={<WelcomePage />} />
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="subscriptions" element={<SubscriptionsPage />} />
        <Route path="subscriptions/new" element={<SubscriptionFormPage />} />
        <Route path="subscriptions/:id" element={<SubscriptionFormPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  useTheme();

  // HashRouter keeps the route after the "#", so deep links and reloads work on GitHub
  // Pages, which can only ever serve index.html from the "/renewly/" path.
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}
