import { useVaultKeyRecord, useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { ErrorAlert, Stack } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { useStatus } from '../extension-app';
import { SetupView, SignInView, UnlockView } from './popup-gates';
import { PopupVault } from './popup-vault';

/** The vault's gates, once signed in: set up on the web, then unlocked. */
function SignedIn({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages();
  const record = useVaultKeyRecord();
  const { state } = useVaultSession();
  if (record.isError) {
    return (
      <Stack className="p-4">
        <ErrorAlert title={t.popup.loadFailed} error={record.error} />
      </Stack>
    );
  }
  if (record.isPending || state.status === 'loading') return null;
  if (record.data === null) return <SetupView passUrl={passUrl} />;
  if (state.status === 'locked') return <UnlockView email={email} passUrl={passUrl} />;
  return <PopupVault email={email} passUrl={passUrl} />;
}

/** The popup of the toolbar's button. */
export function PopupPage() {
  const status = useStatus();
  if (!status.data) return null;
  if (!status.data.signedIn || !status.data.passUrl) return <SignInView />;
  return <SignedIn email={status.data.email ?? ''} passUrl={status.data.passUrl} />;
}
