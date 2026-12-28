import { emptyItemContent } from '@ismou-workspace/pass-contracts/vault';
import { useItemMedia } from '@ismou-workspace/pass-ui';
import { List, Row } from '@ismou-workspace/ui';
import {
  EnvelopeSimpleIcon,
  FingerprintIcon,
  MagicWandIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import type { MenuPick, MenuState, Suggestion } from '../../shared/protocol';
import { useMessages } from '../../translations';

type Ready = Extract<MenuState, { status: 'ready' }>;

/** A login's one-time code as it stands: fetched again once it has changed. */
function CodeRow({
  suggestion,
  code,
  onPick,
  onExpired,
}: {
  suggestion: Suggestion;
  code: NonNullable<Suggestion['code']>;
  onPick: () => void;
  onExpired: () => void;
}) {
  const t = useMessages().menu;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((code.until - now) / 1000));
  useEffect(() => {
    if (seconds === 0) onExpired();
  }, [seconds, onExpired]);
  return (
    <Row
      media={{ icon: 'clock' }}
      title={<span className="font-mono">{code.value}</span>}
      label={code.value}
      detail={t.codeLeft(suggestion.title, seconds)}
      onOpen={onPick}
    />
  );
}

function ItemRow({
  suggestion,
  siteIcons,
  onPick,
}: {
  suggestion: Suggestion;
  siteIcons: boolean;
  onPick: () => void;
}) {
  const media = useItemMedia(
    {
      ...emptyItemContent(suggestion.type),
      title: suggestion.markName || suggestion.title,
      ...(suggestion.iconHost && { urls: [`https://${suggestion.iconHost}`] }),
    },
    siteIcons,
  );
  return (
    <Row media={media} title={suggestion.title} detail={suggestion.subtitle} onOpen={onPick} />
  );
}

/** What Pass can fill in the field, one row each. */
export function MenuSuggestions({
  menu,
  onPick,
  onNewLogin,
  onExpired,
}: {
  menu: Ready;
  onPick: (pick: MenuPick) => void;
  onNewLogin: () => void;
  onExpired: () => void;
}) {
  const t = useMessages().menu;
  const { generated, signUpEmail, passkeys, suggestions, form } = menu;
  const email = menu.field === 'email' || menu.field === 'username' ? signUpEmail : undefined;
  const none = !generated && !email && passkeys.length === 0 && suggestions.length === 0;

  if (none) {
    const nothing =
      form === 'otp'
        ? t.noCode
        : form === 'card'
          ? t.noCard
          : form === 'identity'
            ? t.noIdentity
            : undefined;
    return (
      <div className="grid gap-1">
        <div className="grid gap-2 p-3">
          <b className="font-medium">{nothing ?? t.noLogin(menu.host)}</b>
          {form === 'otp' && <p className="text-small">{t.noCodeText}</p>}
        </div>
        {!nothing && (
          <List>
            <Row media={{ icon: PlusIcon }} title={t.newLogin} onOpen={onNewLogin} />
          </List>
        )}
      </div>
    );
  }

  return (
    <List>
      {generated && (
        <Row
          media={{ icon: MagicWandIcon }}
          title={t.useGenerated}
          detail={<span className="font-mono">{generated}</span>}
          onOpen={() => onPick({ kind: 'generated' })}
        />
      )}
      {email && (
        <Row
          media={{ icon: EnvelopeSimpleIcon }}
          title={email}
          detail={t.signUpEmail}
          onOpen={() => onPick({ kind: 'email' })}
        />
      )}
      {suggestions.map((suggestion) => {
        const pick = () => onPick({ kind: 'item', itemId: suggestion.itemId });
        return suggestion.code ? (
          <CodeRow
            key={suggestion.itemId}
            suggestion={suggestion}
            code={suggestion.code}
            onPick={pick}
            onExpired={onExpired}
          />
        ) : (
          <ItemRow
            key={suggestion.itemId}
            suggestion={suggestion}
            siteIcons={menu.siteIcons}
            onPick={pick}
          />
        );
      })}
      {passkeys.map((passkey) => (
        <Row
          key={passkey.credentialId}
          media={{ icon: FingerprintIcon }}
          title={t.passkey(passkey.userName)}
          detail={t.noPassword}
          onOpen={() =>
            onPick({
              kind: 'passkey',
              itemId: passkey.itemId,
              credentialId: passkey.credentialId,
            })
          }
        />
      ))}
    </List>
  );
}
