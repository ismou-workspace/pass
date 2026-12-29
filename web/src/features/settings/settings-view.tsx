import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { UnlockForm, usePassUiMessages } from '@ismou-workspace/pass-ui';
import { Dialog, Notice } from '@ismou-workspace/ui';
import { useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import { useBrowserPinStore } from '../lock/use-pin-store';
import { ExportDialog } from '../transfer/export-dialog';
import { ImportDialog } from '../transfer/import-dialog';
import { ExtensionPage } from './extension-page';
import { NeverSavedPage } from './never-saved-page';
import { PhonePage } from './phone-page';
import {
  ChangePasswordDialog,
  DeleteEverythingDialog,
  PinDialog,
  RecoveryKeyDialog,
  RemovePinsDialog,
} from './security-dialogs';
import { LockedSettings, type SettingsDialog, UnlockedSettings } from './settings-main';
import type { SettingsPageId } from './use-settings-location';

/**
 * Pass' settings, the same framed by Settings or not: the rows, their pages and dialogs. While
 * the vault is locked, what needs it is off.
 */
export function SettingsView({
  framed,
  page,
  open,
  onDialog,
}: {
  framed: boolean;
  page: SettingsPageId | null;
  open: (page: SettingsPageId | null) => void;
  /** A dialog opened or closed. */
  onDialog?: (open: boolean) => void;
}) {
  const t = useMessages();
  const ui = usePassUiMessages();
  const { state } = useVaultSession();
  const unlocked = state.status === 'unlocked';
  const [dialog, setDialog] = useState<SettingsDialog | 'unlock'>();
  const [pageDialog, setPageDialog] = useState(false);
  const pinStore = useBrowserPinStore();
  const shown = dialog !== undefined || pageDialog;
  useEffect(() => onDialog?.(shown), [onDialog, shown]);
  // Locking takes the dialogs with it.
  useEffect(() => {
    setDialog(undefined);
    setPageDialog(false);
  }, [unlocked]);
  const close = () => setDialog(undefined);

  const needsVault = page === null || page === 'never-saved';
  const Settings = unlocked ? UnlockedSettings : LockedSettings;

  return (
    // The settings' own page takes the page's width, in columns; its sub-pages a reading column.
    <div
      className={
        page === null ? 'mx-auto grid w-full gap-6' : 'mx-auto grid w-full max-w-160 gap-6'
      }
    >
      {needsVault && !unlocked && (
        <Notice
          title={t.lock.title}
          action={{ label: ui.lock.unlock, onAct: () => setDialog('unlock') }}
        >
          {t.settings.lockedText}
        </Notice>
      )}
      {page === null && <Settings framed={framed} open={open} onDialog={setDialog} />}
      {page === 'extension' && <ExtensionPage />}
      {page === 'phone' && <PhonePage />}
      {page === 'never-saved' && unlocked && <NeverSavedPage onDialog={setPageDialog} />}

      {dialog === 'unlock' && (
        <Dialog open onClose={close} title={t.settings.unlockTitle}>
          <UnlockForm pinStore={pinStore} onUnlocked={close} />
        </Dialog>
      )}
      {unlocked && (
        <>
          {dialog === 'password' && <ChangePasswordDialog onClose={close} />}
          {dialog === 'recovery' && <RecoveryKeyDialog onClose={close} />}
          {dialog === 'pin' && <PinDialog changing={false} onClose={close} />}
          {dialog === 'change-pin' && <PinDialog changing onClose={close} />}
          {dialog === 'remove-pins' && <RemovePinsDialog onClose={close} />}
          {dialog === 'import' && <ImportDialog onClose={close} />}
          {dialog === 'export' && <ExportDialog onClose={close} />}
          {dialog === 'delete' && <DeleteEverythingDialog onClose={close} />}
        </>
      )}
    </div>
  );
}
