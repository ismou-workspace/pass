import { Button, List, Select } from '@ismou-workspace/ui';
import { useState } from 'react';
import type { NotificationAction, NotificationState } from '../../shared/protocol';
import { useMessages } from '../../translations';
import { Ask, LoginRow, TitleRow, VaultField } from './notification-body';

type Ready<Kind> = Extract<NotificationState, { status: 'ready'; kind: Kind }>;

interface Answer {
  act: (action: NotificationAction) => void;
  busy: boolean;
}

function SaveLogin({ data, act, busy }: { data: Ready<'save'> } & Answer) {
  const t = useMessages().notification;
  const [vaultId, setVaultId] = useState<string>();
  return (
    <Ask
      title={t.saveTitle}
      actions={
        <>
          <Button
            variant="ink"
            busy={busy}
            onClick={() => act({ kind: 'save', vaultId: vaultId ?? data.vaults[0]?.id })}
          >
            {t.save}
          </Button>
          <Button onClick={() => act({ kind: 'dismiss' })}>{t.notNow}</Button>
          <Button variant="bare" onClick={() => act({ kind: 'never' })}>
            {t.never}
          </Button>
        </>
      }
    >
      <LoginRow title={data.title} detail={data.username || data.host} />
      <VaultField vaults={data.vaults} value={vaultId} onChange={setVaultId} />
    </Ask>
  );
}

function UpdateLogin({ data, act, busy }: { data: Ready<'update'> } & Answer) {
  const t = useMessages().notification;
  return (
    <Ask
      title={t.updateTitle}
      actions={
        <>
          <Button variant="ink" busy={busy} onClick={() => act({ kind: 'update' })}>
            {t.update}
          </Button>
          <Button onClick={() => act({ kind: 'dismiss' })}>{t.notNow}</Button>
        </>
      }
    >
      <LoginRow title={data.title} detail={data.username || data.host} />
      <p className="text-small text-grey">{t.updateText}</p>
    </Ask>
  );
}

const NEW_LOGIN = 'new';

function CreatePasskey({ data, act, busy }: { data: Ready<'passkey-create'> } & Answer) {
  const t = useMessages().notification;
  const [into, setInto] = useState(data.logins[0]?.itemId ?? NEW_LOGIN);
  const [vaultId, setVaultId] = useState<string>();
  const save = () =>
    act(
      into === NEW_LOGIN
        ? { kind: 'passkey-save', vaultId: vaultId ?? data.vaults[0]?.id }
        : { kind: 'passkey-save', itemId: into },
    );
  return (
    <Ask
      title={t.createTitle(data.host)}
      actions={
        <>
          <Button variant="ink" busy={busy} onClick={save}>
            {t.savePasskey}
          </Button>
          <Button variant="bare" onClick={() => act({ kind: 'passkey-elsewhere' })}>
            {t.elsewhere}
          </Button>
        </>
      }
    >
      <p className="text-small text-grey">{t.createText}</p>
      {data.logins.length > 0 && (
        <Select
          label={t.saveTo}
          value={into}
          options={[
            ...data.logins.map((login) => ({
              value: login.itemId,
              label: login.subtitle ? `${login.title} · ${login.subtitle}` : login.title,
            })),
            { value: NEW_LOGIN, label: t.newLogin },
          ]}
          onChange={setInto}
        />
      )}
      {into === NEW_LOGIN && (
        <VaultField vaults={data.vaults} value={vaultId} onChange={setVaultId} />
      )}
    </Ask>
  );
}

function UsePasskey({ data, act }: { data: Ready<'passkey-get'> } & Answer) {
  const t = useMessages().notification;
  const found = data.passkeys.length > 0;
  return (
    <Ask
      title={found ? t.getTitle(data.host) : t.noPasskey}
      actions={
        <Button variant={found ? 'bare' : 'ink'} onClick={() => act({ kind: 'passkey-elsewhere' })}>
          {t.another}
        </Button>
      }
    >
      {found ? (
        <List>
          {data.passkeys.map((passkey) => (
            <TitleRow
              key={passkey.credentialId}
              title={passkey.title}
              detail={passkey.userName}
              onOpen={() =>
                act({
                  kind: 'passkey-use',
                  itemId: passkey.itemId,
                  credentialId: passkey.credentialId,
                })
              }
            />
          ))}
        </List>
      ) : (
        <p className="text-small text-grey">{t.noPasskeyText(data.host)}</p>
      )}
    </Ask>
  );
}

/** What the page's login or passkey asks, the vault open. */
export function NotificationReady({
  data,
  ...answer
}: { data: Extract<NotificationState, { status: 'ready' }> } & Answer) {
  switch (data.kind) {
    case 'save':
      return <SaveLogin data={data} {...answer} />;
    case 'update':
      return <UpdateLogin data={data} {...answer} />;
    case 'passkey-create':
      return <CreatePasskey data={data} {...answer} />;
    case 'passkey-get':
      return <UsePasskey data={data} {...answer} />;
  }
}
