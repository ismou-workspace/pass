import { useVaultSession } from '@ismou-workspace/pass-contracts/client';
import {
  AppIcon,
  Button,
  Caption,
  ColorDot,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  IconButton,
  IconMark,
  Identity,
  Inline,
  PALETTE_COLORS,
  type PaletteColor,
  RowList,
  RowListItem,
  RowTarget,
  SelectButton,
  SelectOptions,
  SelectValue,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { FingerprintIcon, XIcon } from '@phosphor-icons/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ask } from '../../shared/messaging';
import type { NotificationAction } from '../../shared/protocol';
import { useMessages } from '../../translations';
import { openUnlock, tellParent, useKeepBackgroundAwake } from '../extension-app';

const colorOf = (color: string): PaletteColor =>
  (PALETTE_COLORS as readonly string[]).includes(color) ? (color as PaletteColor) : 'cyan';

/** What a page's login or passkey asks, at the top right: answered in one click. */
export function NotificationPage({ token }: { token: string }) {
  const t = useMessages();
  const n = t.notification;
  const ref = useRef<HTMLDivElement>(null);
  useKeepBackgroundAwake();
  const { state } = useVaultSession();
  const notification = useQuery({
    queryKey: ['notification', token, state.status],
    queryFn: () => ask('notification-state', { token }),
  });
  const [vaultId, setVaultId] = useState<string>();
  const [into, setInto] = useState<string>('');
  const act = useMutation({
    mutationFn: (action: NotificationAction) => ask('notification-act', { token, action }),
    onSuccess: () => tellParent({ type: 'close' }),
  });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      tellParent({ type: 'resize', height: element.getBoundingClientRect().height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const data = notification.data;
  useEffect(() => {
    if (data?.status === 'expired') tellParent({ type: 'close' });
  }, [data]);

  const dismiss = () => act.mutate({ kind: 'dismiss' });
  let title: ReactNode = t.app.name;
  let body: ReactNode = null;

  if (data?.status === 'locked') {
    title =
      data.kind === 'passkey-get'
        ? n.passkeyGetTitle('')
        : data.kind === 'passkey-create'
          ? n.passkeyCreateTitle('')
          : n.saveTitle;
    body = (
      <Stack gap="md">
        <Text muted>{n.unlockFirst}</Text>
        <Inline gap="sm" justify="end" wrap>
          {(data.kind === 'passkey-get' || data.kind === 'passkey-create') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => act.mutate({ kind: 'passkey-elsewhere' })}
            >
              {n.elsewhere}
            </Button>
          )}
          <Button size="sm" onClick={() => void openUnlock()}>
            {t.menu.unlock}
          </Button>
        </Inline>
      </Stack>
    );
  } else if (data?.status === 'ready') {
    switch (data.kind) {
      case 'save': {
        title = n.saveTitle;
        const options = data.vaults.map((vault) => ({
          value: vault.id,
          label: vault.name,
          icon: <ColorDot color={colorOf(vault.color)} />,
        }));
        const chosen = vaultId ?? options[0]?.value ?? '';
        const current = options.find((option) => option.value === chosen);
        body = (
          <Stack gap="md">
            <Identity
              title={data.title}
              description={`${data.username ? `${data.username} · ` : ''}${data.host}`}
            />
            {options.length > 1 && current && (
              <Inline gap="sm">
                <Caption>{n.vault}</Caption>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SelectButton>
                      <SelectValue option={current} />
                    </SelectButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <SelectOptions value={chosen} options={options} onValueChange={setVaultId} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </Inline>
            )}
            <Inline gap="sm" justify="end" wrap>
              <Button variant="ghost" size="sm" onClick={() => act.mutate({ kind: 'never' })}>
                {n.never}
              </Button>
              <Button variant="outline" size="sm" onClick={dismiss}>
                {n.notNow}
              </Button>
              <Button
                size="sm"
                loading={act.isPending}
                onClick={() => act.mutate({ kind: 'save', vaultId: chosen })}
              >
                {n.save}
              </Button>
            </Inline>
          </Stack>
        );
        break;
      }
      case 'update':
        title = n.updateTitle;
        body = (
          <Stack gap="md">
            <Text muted>{n.updateDescription(data.title)}</Text>
            <Inline gap="sm" justify="end">
              <Button variant="outline" size="sm" onClick={dismiss}>
                {n.notNow}
              </Button>
              <Button
                size="sm"
                loading={act.isPending}
                onClick={() => act.mutate({ kind: 'update' })}
              >
                {n.update}
              </Button>
            </Inline>
          </Stack>
        );
        break;
      case 'passkey-create': {
        title = n.passkeyCreateTitle(data.host);
        const options = [
          { value: '', label: n.newLogin },
          ...data.logins.map((login) => ({
            value: login.itemId,
            label: login.subtitle ? `${login.title} · ${login.subtitle}` : login.title,
          })),
        ];
        const current = options.find((option) => option.value === into) ?? options[0];
        body = (
          <Stack gap="md">
            <Text muted>{n.passkeyCreateDescription}</Text>
            {data.logins.length > 0 && current && (
              <Inline gap="sm">
                <Caption>{n.passkeyInto}</Caption>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SelectButton>
                      <SelectValue option={current} />
                    </SelectButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <SelectOptions value={into} options={options} onValueChange={setInto} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </Inline>
            )}
            <Inline gap="sm" justify="end" wrap>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => act.mutate({ kind: 'passkey-elsewhere' })}
              >
                {n.elsewhere}
              </Button>
              <Button
                size="sm"
                loading={act.isPending}
                onClick={() => act.mutate({ kind: 'passkey-save', itemId: into || undefined })}
              >
                {n.savePasskey}
              </Button>
            </Inline>
          </Stack>
        );
        break;
      }
      case 'passkey-get':
        title = n.passkeyGetTitle(data.host);
        body = (
          <Stack gap="md">
            {data.passkeys.length === 0 ? (
              <Text muted>{n.noPasskey}</Text>
            ) : (
              <RowList>
                {data.passkeys.map((passkey) => (
                  <RowListItem key={passkey.credentialId}>
                    <RowTarget
                      onClick={() =>
                        act.mutate({
                          kind: 'passkey-use',
                          itemId: passkey.itemId,
                          credentialId: passkey.credentialId,
                        })
                      }
                    >
                      <Identity
                        media={
                          <IconMark>
                            <FingerprintIcon />
                          </IconMark>
                        }
                        title={t.menu.passkey(passkey.userName)}
                        description={passkey.title}
                      />
                    </RowTarget>
                  </RowListItem>
                ))}
              </RowList>
            )}
            <Inline justify="end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => act.mutate({ kind: 'passkey-elsewhere' })}
              >
                {n.elsewhere}
              </Button>
            </Inline>
          </Stack>
        );
        break;
    }
  }

  return (
    <div ref={ref}>
      <Stack gap="md" className="p-4">
        <Inline gap="sm" justify="between">
          <Inline gap="sm">
            <AppIcon brand="pass" size="sm" />
            <Text strong>{title}</Text>
          </Inline>
          <IconButton
            variant="ghost"
            size="icon-xs"
            label={n.close}
            icon={<XIcon />}
            onClick={dismiss}
          />
        </Inline>
        {body}
        <ErrorAlert title={n.failed} error={act.error} />
      </Stack>
    </div>
  );
}
