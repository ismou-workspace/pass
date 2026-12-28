import { useUndoable } from '@ismou-workspace/app-react';
import { useChangeSettings, useSettings } from '@ismou-workspace/pass-contracts/client';
import { siteOf } from '@ismou-workspace/pass-contracts/vault';
import { Button, Dialog, Field, IconButton, SettingGroup, SettingRow } from '@ismou-workspace/ui';
import { PlusIcon, XIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

/** The host an address names, when it names a site: `example.com`, never a bare word. */
export function siteHost(address: string): string | undefined {
  const host = siteOf(address)?.hostname;
  return host && (host.includes('.') || host === 'localhost') ? host : undefined;
}

type List = 'neverSave' | 'neverSaveApps';

/** The sites and phone apps where Pass never offers to save a login. */
export function NeverSavedPage({ onDialog }: { onDialog: (open: boolean) => void }) {
  const t = useMessages();
  const m = t.never;
  const { done } = useUndoable();
  const settings = useSettings();
  const change = useChangeSettings();
  const [adding, setAdding] = useState(false);
  const content = settings.data?.content;
  if (!content) return null;

  const entries: { list: List; name: string }[] = [
    ...content.neverSave.map((name) => ({ list: 'neverSave' as const, name })),
    ...content.neverSaveApps.map((name) => ({ list: 'neverSaveApps' as const, name })),
  ];

  function remove(list: List, name: string) {
    change.mutate(
      (current) => ({ ...current, [list]: current[list].filter((one) => one !== name) }),
      {
        onSuccess: () =>
          done({
            message: m.removed,
            undo: () =>
              change.mutateAsync((current) => ({
                ...current,
                [list]: [...new Set([...current[list], name])],
              })),
          }),
        onError: () => done({ message: t.settings.failed }),
      },
    );
  }

  const setOpen = (open: boolean) => {
    setAdding(open);
    onDialog(open);
  };

  return (
    <>
      <p>{m.text}</p>
      {entries.length === 0 ? (
        <p role="status">{m.empty}</p>
      ) : (
        <SettingGroup>
          {entries.map(({ list, name }) => (
            <SettingRow
              key={`${list}-${name}`}
              title={name}
              end={
                <IconButton
                  icon={XIcon}
                  label={m.remove(name)}
                  onClick={() => remove(list, name)}
                />
              }
            />
          ))}
        </SettingGroup>
      )}
      <Button icon={PlusIcon} onClick={() => setOpen(true)}>
        {m.add}
      </Button>
      {adding && (
        <AddSite
          onClose={() => setOpen(false)}
          onAdd={(host) =>
            change.mutate(
              (current) => ({ ...current, neverSave: [...new Set([...current.neverSave, host])] }),
              {
                onSuccess: () => setOpen(false),
                onError: () => done({ message: t.settings.failed }),
              },
            )
          }
        />
      )}
    </>
  );
}

function AddSite({ onClose, onAdd }: { onClose: () => void; onAdd: (host: string) => void }) {
  const t = useMessages();
  const m = t.never;
  const [address, setAddress] = useState('');
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const host = siteHost(address);
    setInvalid(!host);
    if (host) onAdd(host);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.dialog}
      actions={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button type="submit" form="pass-never" variant="ink">
            {m.addAction}
          </Button>
        </>
      }
    >
      <form id="pass-never" noValidate onSubmit={submit}>
        <Field
          label={m.site}
          value={address}
          autoComplete="off"
          autoFocus
          maxLength={2_000}
          error={invalid ? m.invalid : undefined}
          onChange={(event) => setAddress(event.target.value)}
        />
      </form>
    </Dialog>
  );
}
