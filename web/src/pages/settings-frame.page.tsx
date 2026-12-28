import { useSettingsFrame } from '@ismou-workspace/app-react';
import { DialogViewContext, PageHead } from '@ismou-workspace/ui';
import { useCallback } from 'react';
import { useLockListener } from '../features/lock/lock-channel';
import { useAutoLock } from '../features/lock/use-auto-lock';
import { SettingsView } from '../features/settings/settings-view';
import { settingsPageId, useSettingsLocation } from '../features/settings/use-settings-location';
import { useMessages } from '../translations';

/**
 * The settings, framed by the core's Settings: no page of Pass around them. The frame hears its
 * parent only, and tells it its page, height and whether a dialog is open: never anything of
 * the vault.
 */
export function SettingsFramePage() {
  const t = useMessages();
  const { page, open } = useSettingsLocation();
  useLockListener();
  useAutoLock();
  const onPage = useCallback(
    (next: string | null) => open(settingsPageId(next), { replace: true }),
    [open],
  );
  const frame = useSettingsFrame({ page, onPage });
  const titles = {
    extension: t.extension.title,
    phone: t.phone.title,
    'never-saved': t.never.title,
  };
  return (
    <DialogViewContext.Provider value={frame.view}>
      <div className="grid grid-cols-1 gap-4 p-4">
        {page && <PageHead title={titles[page]} onBack={() => open(null)} />}
        <SettingsView framed={frame.framed} page={page} open={open} onDialog={frame.setDialog} />
      </div>
    </DialogViewContext.Provider>
  );
}
