import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { PASS_WEB_PATHS } from '../app.paths';
import { broadcastLock } from '../features/lock/lock-channel';

/** The command "Lock Pass": this page, every other one in this browser, then the start. */
export function LockPage() {
  const { lock } = useVaultSession();
  const navigate = useNavigate();
  useEffect(() => {
    broadcastLock();
    void lock().then(() => navigate(PASS_WEB_PATHS.items, { replace: true }));
  }, [lock, navigate]);
  return null;
}
