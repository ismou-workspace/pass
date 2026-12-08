import { AppAccountMenu, useLauncherApps } from '@ismou-workspace/app-react';
import { AppFrame, AppIcon } from '@ismou-workspace/ui';
import { Link, Outlet } from 'react-router';
import { PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { VaultGate } from '../lock/vault-gate';
import { PassSearchPalette } from '../search/pass-search-palette';
import { NewItemAction } from './new-item-action';
import { PassNavigation } from './pass-navigation';

/**
 * Pass' frame, once the vault is unlocked. No assistant dock: nothing in Pass is for the
 * assistant, whose model would read what the page tells it.
 */
export function PassLayout() {
  const t = useMessages();
  const apps = useLauncherApps();

  return (
    <VaultGate>
      <AppFrame
        appIcon={<AppIcon brand="pass" />}
        appName={t.layout.appName}
        apps={apps}
        brandLink={<Link to={PASS_WEB_PATHS.items} />}
        navigation={<PassNavigation />}
        action={<NewItemAction />}
        search={<PassSearchPalette />}
        account={<AppAccountMenu />}
        layout="panels"
      >
        <Outlet />
      </AppFrame>
    </VaultGate>
  );
}
