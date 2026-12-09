import {
  PinRefusedError,
  useDevicePin,
  useSiteIcon,
  useUnlockWithPin,
  useVaultSession,
} from '@ismou-workspace/pass-contracts/client';
import { emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { ItemMark } from '@ismou-workspace/pass-ui';
import {
  AppIcon,
  Button,
  Caption,
  Code,
  CodeInput,
  IconMark,
  Identity,
  Inline,
  LetterMark,
  RowList,
  RowListItem,
  RowTarget,
  Stack,
  Text,
  TextLink,
} from '@ismou-workspace/ui';
import { EnvelopeSimpleIcon, FingerprintIcon, MagicWandIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ask } from '../../shared/messaging';
import type { MenuPick, Suggestion } from '../../shared/protocol';
import { useMessages } from '../../translations';
import {
  extensionPinStore,
  openUnlock,
  tellParent,
  useKeepBackgroundAwake,
} from '../extension-app';

/** The frame's whole height, told to the page as it changes. */
function useReportHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      tellParent({ type: 'resize', height: element.getBoundingClientRect().height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function SuggestionMark({ suggestion }: { suggestion: Suggestion }) {
  const icon = useSiteIcon(suggestion.iconHost);
  if (suggestion.type === 'login')
    return <LetterMark name={suggestion.markName || suggestion.title} src={icon} />;
  return <ItemMark content={emptyItemContent(suggestion.type)} />;
}

function Row({
  media,
  title,
  description,
  onPick,
}: {
  media: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  onPick: () => void;
}) {
  return (
    <RowListItem>
      <RowTarget onClick={onPick}>
        <Identity media={media} title={title} description={description} />
      </RowTarget>
    </RowListItem>
  );
}

/**
 * Locked: with this browser's PIN, six small boxes unlocking on the last digit, right under the
 * field; the suggestions follow once unlocked. Without a PIN (or after too many wrong ones), the
 * popup, for the master password.
 */
function MenuUnlock() {
  const m = useMessages().menu;
  const devicePin = useDevicePin(extensionPinStore);
  const unlockWithPin = useUnlockWithPin(extensionPinStore);
  const [pin, setPin] = useState('');
  // A wrong PIN empties the boxes (new ones).
  const [attempt, setAttempt] = useState(0);

  if (devicePin.isPending) return null;
  const refused = unlockWithPin.error instanceof PinRefusedError ? unlockWithPin.error : null;
  if (!devicePin.data) {
    return (
      <Stack gap="sm">
        <Text muted>{refused?.reason === 'forgotten' ? m.pinForgotten : m.locked}</Text>
        <div>
          <Button size="sm" onClick={() => void openUnlock()}>
            {m.unlock}
          </Button>
        </div>
      </Stack>
    );
  }
  return (
    <Stack gap="sm">
      <Text muted>{m.pinPrompt}</Text>
      <CodeInput
        key={attempt}
        size="sm"
        masked
        aria-label={m.pin}
        aria-invalid={refused ? true : undefined}
        value={pin}
        onChange={setPin}
        onComplete={(code) =>
          unlockWithPin.mutate(code, {
            onError: () => {
              setPin('');
              setAttempt((count) => count + 1);
            },
          })
        }
        disabled={unlockWithPin.isPending}
      />
      {refused?.reason === 'wrong' && <Caption>{m.wrongPin}</Caption>}
      <div>
        <Button variant="link" size="sm" onClick={() => void openUnlock()}>
          {m.usePassword}
        </Button>
      </div>
    </Stack>
  );
}

/** The suggestions under a page's field: what Pass can fill there, picked with one click. */
export function MenuPage({ token }: { token: string }) {
  const t = useMessages();
  const m = t.menu;
  const ref = useReportHeight();
  useKeepBackgroundAwake();
  const { state } = useVaultSession();
  const menu = useQuery({
    queryKey: ['menu', token, state.status],
    queryFn: () => ask('menu-state', { token }),
  });

  async function pick(choice: MenuPick) {
    const answer = await ask('menu-pick', { token, pick: choice }).catch(() => ({
      copy: undefined,
    }));
    if (answer.copy) await navigator.clipboard.writeText(answer.copy).catch(() => {});
    tellParent({ type: 'close' });
  }

  const data = menu.data;
  let body: ReactNode = null;
  if (data?.status === 'expired') body = <Caption>{m.expired}</Caption>;
  else if (data?.status === 'signed-out') body = <Text muted>{m.signedOut}</Text>;
  else if (data?.status === 'no-vault') {
    body = (
      <Stack gap="sm">
        <Text muted>{m.noVault}</Text>
        <TextLink external href={data.passUrl}>
          {m.setUp}
        </TextLink>
      </Stack>
    );
  } else if (data?.status === 'locked') {
    body = <MenuUnlock />;
  } else if (data?.status === 'ready') {
    const rows: ReactNode[] = [];
    if (data.generated) {
      rows.push(
        <Row
          key="generated"
          media={
            <IconMark>
              <MagicWandIcon />
            </IconMark>
          }
          title={m.useGenerated}
          description={<Code size="body">{data.generated}</Code>}
          onPick={() => void pick({ kind: 'generated' })}
        />,
      );
    }
    if (data.signUpEmail && (data.field === 'email' || data.field === 'username')) {
      rows.push(
        <Row
          key="email"
          media={
            <IconMark>
              <EnvelopeSimpleIcon />
            </IconMark>
          }
          title={m.useEmail(data.signUpEmail)}
          onPick={() => void pick({ kind: 'email' })}
        />,
      );
    }
    for (const passkey of data.passkeys) {
      rows.push(
        <Row
          key={`passkey-${passkey.credentialId}`}
          media={
            <IconMark>
              <FingerprintIcon />
            </IconMark>
          }
          title={m.passkey(passkey.userName)}
          description={passkey.title}
          onPick={() =>
            void pick({
              kind: 'passkey',
              itemId: passkey.itemId,
              credentialId: passkey.credentialId,
            })
          }
        />,
      );
    }
    for (const suggestion of data.suggestions) {
      rows.push(
        <Row
          key={suggestion.itemId}
          media={<SuggestionMark suggestion={suggestion} />}
          title={suggestion.title}
          description={suggestion.code ? m.code(suggestion.code) : suggestion.subtitle}
          onPick={() => void pick({ kind: 'item', itemId: suggestion.itemId })}
        />,
      );
    }
    const empty =
      data.form === 'otp'
        ? m.noCode
        : data.form === 'card'
          ? m.noCard
          : data.form === 'identity'
            ? m.noIdentity
            : undefined;
    body =
      rows.length > 0 ? (
        <RowList>{rows}</RowList>
      ) : empty ? (
        <Text muted>{empty}</Text>
      ) : (
        <Stack gap="sm">
          <Text strong>{m.noItem}</Text>
          <Text muted>{m.noItemDescription(data.host)}</Text>
          <div>
            <Button asChild variant="outline" size="sm">
              <a href={`${data.passUrl}/?new=login`} target="_blank" rel="noreferrer">
                {m.newLogin}
              </a>
            </Button>
          </div>
        </Stack>
      );
  }

  return (
    <div ref={ref}>
      <Stack gap="sm" className="p-3">
        <Inline gap="sm">
          <AppIcon brand="pass" size="sm" />
          <Caption>
            {data?.status === 'ready'
              ? data.form === 'sign-up'
                ? `${m.signUp} · ${data.host}`
                : data.host
              : t.app.name}
          </Caption>
        </Inline>
        {body}
      </Stack>
    </div>
  );
}
