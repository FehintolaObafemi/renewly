import type { ComponentType } from 'react';
import {
  CalendarIcon,
  DashboardIcon,
  ImportIcon,
  InsightsIcon,
  SettingsIcon,
  SubscriptionsIcon,
  type IconProps,
} from './icons';

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<IconProps>;
}

/**
 * The five destinations in the mobile bottom bar. They also come first in the sidebar.
 *
 * A link counts as current on its own path and on anything nested below it, so
 * Subscriptions stays marked on /subscriptions/new. React Router makes "/" the one
 * exception: it is only current on the dashboard itself.
 */
export const PRIMARY_NAV: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', icon: DashboardIcon },
  { to: '/subscriptions', label: 'Subscriptions', icon: SubscriptionsIcon },
  { to: '/calendar', label: 'Calendar', icon: CalendarIcon },
  { to: '/import', label: 'Import', icon: ImportIcon },
  { to: '/insights', label: 'Insights', icon: InsightsIcon },
];

/**
 * Settings closes the sidebar on desktop. On mobile it lives in the top bar instead, which
 * keeps the bottom bar at five items so every label fits a 375px screen.
 */
export const SETTINGS_NAV: NavItem = { to: '/settings', label: 'Settings', icon: SettingsIcon };
