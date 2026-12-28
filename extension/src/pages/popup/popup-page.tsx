import { useVaultKeyRecord, useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { PageState } from '@ismou-workspace/ui';
import { useStatus } from '../extension-app';
import {
  PermissionView,
  SessionOverView,
  SetupView,
  SignInView,
  UnlockView,
  useSitesAllowed,
} from './popup-gates';
import { PopupVault } from './popup-vault';

/** The vault's gates, once signed in: set up on the web, then unlocked. */
function SignedIn({ email, name, passUrl }: { email: string; name: string; passUrl: string }) {
  const record = useVaultKeyRecord();
  const { state } = useVaultSession();
  const sites = useSitesAllowed();
  if (state.status === 'loading' || sites.isPending) return null;
  if (sites.data === false) return <PermissionView />;
  // Unlocked already: the device's copy serves, the server answering or not.
  if (state.status === 'unlocked' && record.data !== null) {
    return <PopupVault email={email} name={name} passUrl={passUrl} />;
  }
  if (record.data === null) return <SetupView email={email} passUrl={passUrl} />;
  if (record.isPending) return <PageState state="loading" />;
  return <UnlockView email={email} passUrl={passUrl} />;
}

/** The popup of the toolbar's button. */
export function PopupPage() {
  const status = useStatus();
  if (!status.data) return null;
  const { signedIn, passUrl, email = '', name = '', sessionOver } = status.data;
  if (sessionOver) return <SessionOverView coreUrl={sessionOver.coreUrl} />;
  if (!signedIn || !passUrl) return <SignInView />;
  return <SignedIn email={email} name={name || email} passUrl={passUrl} />;
}
