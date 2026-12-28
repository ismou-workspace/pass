import { useAppSession } from '@ismou-workspace/app-react';
import { useMemo } from 'react';
import { browserPinStore } from './device-stores';

/** This browser's PIN for the account signed in. */
export function useBrowserPinStore() {
  const { account } = useAppSession();
  return useMemo(() => browserPinStore(account.id), [account.id]);
}
