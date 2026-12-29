import {
  appOf,
  type CustomField,
  type DecryptedItem,
  identityName,
  siteOf,
  siteTitle,
  totpCode,
} from '@ismou-workspace/pass-contracts/vault';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  CopySecretButton,
  ExpiringCode,
  IconButton,
  linkStyles,
  PassLine,
  SecretRow,
} from '@ismou-workspace/ui';
import {
  ArrowSquareOutIcon,
  FingerprintIcon,
  LinkBreakIcon,
  PencilSimpleIcon,
} from '@phosphor-icons/react';
import { type ReactNode, useState } from 'react';
import { usePassUiMessages } from '../translations';
import { useAgo, useItemTitle, useNow } from './item-parts';
import { LargeTypeDialog } from './large-type-dialog';
import { PasswordHistoryDialog } from './password-history-dialog';

/** What was copied: a `username` (or a site) stays in the clipboard, the rest is cleared. */
export type CopiedKind = 'username' | 'password' | 'code' | 'other';

export interface ItemDetailsProps {
  item: DecryptedItem;
  /** Its vault's name, shown when there is more than one. */
  vaultName?: string | undefined;
  /** What is wrong with it: one notice, above the rows. */
  notice?: ReactNode;
  /** Copies as this client does (and clears the clipboard later). */
  onCopy: (value: string, kind: CopiedKind, label: string) => unknown;
  /** Removes an Android app's address. Left out: read-only. */
  onUnlinkApp?: ((url: string) => void) | undefined;
  /** Opens the form: offered where a setup key doesn't work. */
  onEdit?: (() => void) | undefined;
  /** The password just changed shows. */
  revealPassword?: boolean;
}

const UNUSED_AFTER_MS = 365 * 86_400_000;

/** Everything an item holds, each value copied without being shown unless asked for. */
export function ItemDetails({ item, ...props }: ItemDetailsProps) {
  // What is shown or open goes with the item.
  return <Details key={`${item.id}:${props.revealPassword ?? false}`} item={item} {...props} />;
}

function Details({
  item,
  vaultName,
  notice,
  onCopy,
  onUnlinkApp,
  onEdit,
  revealPassword,
}: ItemDetailsProps) {
  const t = usePassUiMessages();
  const f = t.items.fields;
  const ago = useAgo();
  const titleOf = useItemTitle();
  const locale = useLocale();
  const { content } = item;
  // One hidden value at a time.
  const [shown, setShown] = useState(revealPassword ? 'password' : undefined);
  const [large, setLarge] = useState(false);
  const [history, setHistory] = useState(false);

  const copy = (value: string, label: string, kind: CopiedKind = 'other') =>
    onCopy(value, kind, label);

  function plain(
    label: string,
    value: string,
    options: {
      kind?: CopiedKind;
      long?: boolean;
      key?: string;
      buttons?: ReactNode;
      /** What is written, when it is not what is copied. */
      shown?: string;
    } = {},
  ) {
    if (!value) return null;
    const act = () => copy(value, label, options.kind);
    return (
      <PassLine
        key={options.key ?? label}
        label={label}
        value={options.shown ?? value}
        long={options.long}
        onPress={() => void act()}
      >
        {options.buttons}
        <CopySecretButton value={value} label={t.ui.secretRow.copy(label)} onCopy={act} />
      </PassLine>
    );
  }

  function secret(
    id: string,
    label: string,
    value: string,
    kind: CopiedKind = 'other',
    onEnlarge?: () => void,
  ) {
    if (!value) return null;
    return (
      <SecretRow
        key={id}
        label={label}
        value={value}
        shown={shown === id}
        onShownChange={(next) => setShown(next ? id : undefined)}
        onCopy={() => copy(value, label, kind)}
        {...(onEnlarge && { onEnlarge })}
      />
    );
  }

  function custom(field: CustomField) {
    const label = field.label || t.form.fieldName;
    if (field.kind === 'hidden') return secret(`field-${field.id}`, label, field.value);
    if (field.kind === 'text') return plain(label, field.value, { key: field.id, long: true });
    return field.value ? (
      <CodeRow
        key={field.id}
        label={label}
        secret={field.value}
        onCopy={(code) => copy(code, label, 'code')}
        onEdit={onEdit}
      />
    ) : null;
  }

  const rows: ReactNode[] = [];
  if (content.type === 'login') {
    rows.push(
      plain(f.username, content.username, { kind: 'username' }),
      plain(f.email, content.email, { kind: 'username' }),
      secret('password', f.password, content.password, 'password', () => setLarge(true)),
      content.totp.trim() ? (
        <CodeRow
          key="code"
          label={f.code}
          secret={content.totp}
          onCopy={(code) => copy(code, f.code, 'code')}
          onEdit={onEdit}
        />
      ) : null,
      ...content.passkeys.map((passkey) => (
        <PassLine
          key={passkey.credentialId}
          label={f.passkey}
          long
          value={
            <>
              {passkey.userName || passkey.userDisplayName || passkey.rpId}
              <small className="block text-grey text-small">
                {t.items.passkeyFor(
                  passkey.rpId,
                  new Date(passkey.createdAt).toLocaleDateString(locale),
                )}
              </small>
            </>
          }
        >
          <FingerprintIcon aria-hidden className="mr-3 size-5 shrink-0" />
        </PassLine>
      )),
      ...content.urls.map((url, index) => {
        const site = siteOf(url);
        if (!site) return null;
        const href = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
        return plain(f.site, url, {
          kind: 'username',
          key: `site-${index}`,
          shown: site.hostname,
          buttons: (
            <IconButton
              icon={ArrowSquareOutIcon}
              label={`${t.items.openSite} ${site.hostname}`}
              onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}
            />
          ),
        });
      }),
      ...content.urls.filter(appOf).map((url) => (
        <PassLine key={url} label={f.app} value={siteTitle(url)}>
          {onUnlinkApp && (
            <IconButton
              icon={LinkBreakIcon}
              label={t.items.stopApp}
              onClick={() => onUnlinkApp(url)}
            />
          )}
        </PassLine>
      )),
    );
  }
  if (content.type === 'card') {
    const expiry = [content.expiryMonth, content.expiryYear].filter(Boolean).join('/');
    rows.push(
      plain(f.holder, content.holder),
      secret('number', f.number, content.number),
      plain(f.expiry, expiry),
      secret('code', f.securityCode, content.code),
      secret('pin', f.pin, content.pin),
    );
  }
  if (content.type === 'identity') {
    const address = [
      content.address1,
      content.address2,
      [content.postalCode, content.city].filter(Boolean).join(' '),
      content.state,
      content.country,
    ]
      .filter(Boolean)
      .join('\n');
    rows.push(
      plain(f.name, identityName(content)),
      plain(f.email, content.email),
      plain(f.phone, content.phone),
      plain(f.company, content.company),
      plain(f.address, address, { long: true }),
    );
  }
  if (content.type === 'note') rows.push(plain(f.note, content.note, { long: true }));
  rows.push(...content.fields.map(custom));
  if (content.type !== 'note') rows.push(plain(f.note, content.note, { long: true }));
  const drawn = rows.filter(Boolean);

  const created = ago(item.createdAt);
  const edited = ago(item.updatedAt);
  const previous = content.type === 'login' ? content.passwordHistory : [];

  return (
    <div className="grid grid-cols-1 gap-3">
      {notice}
      <div>
        {drawn.length === 0 && <p>{t.items.empty}</p>}
        {drawn}
        {vaultName && <PassLine label={f.vault} value={vaultName} />}
      </div>
      <p className="text-grey text-small">
        {t.items.history(created, edited === created ? null : edited)}
        {content.lastUsedAt && ` ${lastUse(content.lastUsedAt)}`}
        {previous.length > 0 && (
          <>
            {' '}
            <button type="button" className={linkStyles} onClick={() => setHistory(true)}>
              {t.items.previous(previous.length)}
            </button>
          </>
        )}
      </p>
      {large && content.type === 'login' && (
        <LargeTypeDialog
          title={titleOf(content)}
          password={content.password}
          onCopy={() => void copy(content.password, f.password, 'password')}
          onClose={() => setLarge(false)}
        />
      )}
      {history && (
        <PasswordHistoryDialog
          history={previous}
          onCopy={(password) => copy(password, f.password)}
          onClose={() => setHistory(false)}
        />
      )}
    </div>
  );

  function lastUse(at: string) {
    return Date.now() - new Date(at).getTime() > UNUSED_AFTER_MS
      ? t.items.notUsed
      : t.items.lastUsed(ago(at));
  }
}

/** A one-time code, the next arriving in place; a key that makes none says so. */
function CodeRow({
  label,
  secret,
  onCopy,
  onEdit,
}: {
  label: string;
  secret: string;
  onCopy: (code: string) => unknown;
  onEdit?: (() => void) | undefined;
}) {
  const t = usePassUiMessages();
  const now = useNow();
  const current = totpCode(secret, now);
  if (!current) {
    return (
      <PassLine
        label={label}
        long
        value={
          <>
            {t.items.noCode}
            <small className="block text-grey text-small">{t.items.badKey}</small>
          </>
        }
      >
        {onEdit && <IconButton icon={PencilSimpleIcon} label={t.items.edit} onClick={onEdit} />}
      </PassLine>
    );
  }
  return (
    <ExpiringCode
      label={label}
      code={current.code}
      period={current.period}
      until={now + current.remainingMs}
      onCopy={onCopy}
    />
  );
}
