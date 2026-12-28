import { usePageContext, usePageLocalSearch } from '@ismou-workspace/app-react';
import type { DecryptedVault } from '@ismou-workspace/pass-contracts/vault';
import { WindowDrop } from '@ismou-workspace/ui';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { Outlet } from 'react-router';
import { useMessages } from '../../translations';
import { ItemDialog, type ItemDialogTarget } from '../items/item-dialog';
import { useLockListener } from '../lock/lock-channel';
import { useRecordRecovery } from '../lock/recovery-mark';
import { useAutoLock } from '../lock/use-auto-lock';
import { usePassSearch } from '../search/use-pass-search';
import { ImportDialog } from '../transfer/import-dialog';
import { VaultDialog } from '../vaults/vault-dialog';
import { type PassDialogs, PassDialogsContext } from './pass-dialogs';
import { VaultGate } from './vault-gate';

type Opened =
  | { kind: 'item'; target: ItemDialogTarget }
  | { kind: 'vault'; vault?: DecryptedVault }
  | { kind: 'import'; file?: File };

/**
 * Every page of Pass: what listens whether locked or not (the lock of another page, the bar's
 * search), then the vault's gate, then the dialogs any page opens.
 */
export function PassShell() {
  useLockListener();
  useAutoLock();
  // The bar is told the app's name and nothing of what it holds.
  usePageContext({ title: 'Pass' });
  usePageLocalSearch(usePassSearch());
  return (
    <VaultGate>
      <Dialogs>
        <Outlet />
      </Dialogs>
    </VaultGate>
  );
}

function Dialogs({ children }: { children: ReactNode }) {
  const t = useMessages();
  useRecordRecovery();
  const [opened, setOpened] = useState<Opened>();
  const newItem = useCallback<PassDialogs['newItem']>(
    (type, options) => setOpened({ kind: 'item', target: { type, ...options } }),
    [],
  );
  const dialogs = useMemo<PassDialogs>(
    () => ({
      newItem,
      editItem: (item) => setOpened({ kind: 'item', target: { item } }),
      editVault: (vault) => setOpened({ kind: 'vault', vault }),
      importFile: (file) => setOpened({ kind: 'import', file }),
    }),
    [newItem],
  );
  const close = () => setOpened(undefined);
  return (
    <PassDialogsContext.Provider value={dialogs}>
      <WindowDrop
        where={t.transfer.dropHere}
        disabled={opened !== undefined}
        onDrop={([dropped]) => dropped && dialogs.importFile(dropped.file)}
      >
        {children}
      </WindowDrop>
      {opened?.kind === 'item' && <ItemDialog target={opened.target} onClose={close} />}
      {opened?.kind === 'vault' && <VaultDialog vault={opened.vault} onClose={close} />}
      {opened?.kind === 'import' && <ImportDialog file={opened.file} onClose={close} />}
    </PassDialogsContext.Provider>
  );
}
