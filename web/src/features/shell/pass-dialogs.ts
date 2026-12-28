import type {
  DecryptedItem,
  DecryptedVault,
  ItemType,
} from '@ismou-workspace/pass-contracts/vault';
import { createContext, useContext } from 'react';

/** The dialogs every page opens, drawn once by the shell. */
export interface PassDialogs {
  /** A new item, maybe in a vault, a login maybe with a password already made. */
  newItem: (type: ItemType, options?: { vaultId?: string; password?: string }) => void;
  editItem: (item: DecryptedItem) => void;
  /** A new vault when none is given. */
  editVault: (vault?: DecryptedVault) => void;
  importFile: (file?: File) => void;
}

export const PassDialogsContext = createContext<PassDialogs | null>(null);

export function usePassDialogs(): PassDialogs {
  const dialogs = useContext(PassDialogsContext);
  if (!dialogs) throw new Error('Outside the Pass shell.');
  return dialogs;
}
