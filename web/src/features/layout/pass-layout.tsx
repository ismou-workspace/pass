import { AppAccountMenu, useLauncherApps } from '@ismou-workspace/app-react';
import { AppFrame, AppIcon } from '@ismou-workspace/ui';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router';
import { PASS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { VaultGate } from '../lock/vault-gate';
import { PassSearchPalette } from '../search/pass-search-palette';
import { NewItemAction } from './new-item-action';
import { PassNavigation, PassSettingsNavigation } from './pass-navigation';

/**
 * Pass' frame, once the vault is unlocked. No assistant dock: nothing in Pass is for the
 * assistant, whose model would read what the page tells it.
 */
export function PassLayout() {
  const t = useMessages();
  const apps = useLauncherApps();
  // A page entered by a link comes from the right, one reached by the history's back from the left.
  const { pathname } = useLocation();
  const navigation = useNavigationType();

  return (
    <VaultGate>
      <AppFrame
        appIcon={<AppIcon brand="pass" />}
        appName={t.layout.appName}
        apps={apps}
        brandLink={<Link to={PASS_WEB_PATHS.items} />}
        navigation={<PassNavigation />}
        sidebarFooter={<PassSettingsNavigation />}
        action={<NewItemAction />}
        search={<PassSearchPalette />}
        account={<AppAccountMenu />}
        pageKey={pathname}
        pageDirection={navigation === 'POP' ? 'back' : 'forward'}
        layout="panels"
      >
        <Outlet />
      </AppFrame>
    </VaultGate>
  );
}
