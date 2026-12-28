import type { RouteObject } from 'react-router';
import { PASS_WEB_PATHS } from './app.paths';
import { PassShell } from './features/shell/pass-shell';
import { ErrorPage, NotFoundPage } from './pages/error.page';
import { GeneratorPage } from './pages/generator.page';
import { HealthPage } from './pages/health.page';
import { ItemPage } from './pages/item.page';
import { ItemsPage } from './pages/items.page';
import { LockPage } from './pages/lock.page';
import { SettingsRoute } from './pages/settings.page';
import { SettingsFramePage } from './pages/settings-frame.page';
import { TrashPage } from './pages/trash.page';
import { VaultPage, VaultsPage } from './pages/vaults.page';

export const appRoutes: RouteObject[] = [
  // Framed by the core's Settings: no page of Pass around it, no bar, its own gate.
  { path: PASS_WEB_PATHS.settingsFrame, Component: SettingsFramePage, ErrorBoundary: ErrorPage },
  {
    path: PASS_WEB_PATHS.settingsFramePage,
    Component: SettingsFramePage,
    ErrorBoundary: ErrorPage,
  },
  { path: PASS_WEB_PATHS.lock, Component: LockPage },
  {
    Component: PassShell,
    ErrorBoundary: ErrorPage,
    children: [
      { path: PASS_WEB_PATHS.items, Component: ItemsPage },
      { path: PASS_WEB_PATHS.vaults, Component: VaultsPage },
      { path: PASS_WEB_PATHS.vault, Component: VaultPage },
      { path: PASS_WEB_PATHS.health, Component: HealthPage },
      { path: PASS_WEB_PATHS.generator, Component: GeneratorPage },
      { path: PASS_WEB_PATHS.trash, Component: TrashPage },
      { path: PASS_WEB_PATHS.item, Component: ItemPage },
      { path: PASS_WEB_PATHS.settings, Component: SettingsRoute },
      { path: PASS_WEB_PATHS.settingsPage, Component: SettingsRoute },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
