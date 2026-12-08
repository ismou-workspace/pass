import type { RouteObject } from 'react-router';
import { PASS_WEB_PATHS } from './app.paths';
import { PassLayout } from './features/layout/pass-layout';
import { ErrorPage } from './pages/error.page';
import { GeneratorPage } from './pages/generator.page';
import { HealthPage } from './pages/health.page';
import { ItemsPage } from './pages/items.page';
import { SettingsPage } from './pages/settings.page';

export const appRoutes: RouteObject[] = [
  {
    Component: PassLayout,
    ErrorBoundary: ErrorPage,
    children: [
      { path: PASS_WEB_PATHS.items, Component: ItemsPage },
      { path: PASS_WEB_PATHS.favorites, Component: ItemsPage },
      { path: PASS_WEB_PATHS.type, Component: ItemsPage },
      { path: PASS_WEB_PATHS.vault, Component: ItemsPage },
      { path: PASS_WEB_PATHS.trash, Component: ItemsPage },
      { path: PASS_WEB_PATHS.health, Component: HealthPage },
      { path: PASS_WEB_PATHS.generator, Component: GeneratorPage },
      { path: PASS_WEB_PATHS.settings, Component: SettingsPage },
    ],
  },
];
