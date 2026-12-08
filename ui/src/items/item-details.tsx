import {
  type CustomField,
  cardEnding,
  type DecryptedItem,
  hostOf,
  type ItemContent,
  identityName,
  siteOf,
} from '@ismou-workspace/pass-contracts/vault';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  DescriptionItem,
  DescriptionList,
  IconMark,
  Identity,
  InlineField,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  SectionLabel,
  Stack,
  TextLink,
} from '@ismou-workspace/ui';
import { FingerprintIcon } from '@phosphor-icons/react';
import { type ReactNode, useState } from 'react';
import { usePassUiMessages } from '../translations';
import { CopyButton, currentTotp, SecretText, TotpView, useReveal } from './item-parts';

function useFormatDate() {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (iso: string) => format.format(new Date(iso));
}

interface FieldProps {
  label: string;
  value: string;
  /** Hidden until shown. */
  secret?: boolean;
  /** Copied: a used generated password, a code's use. */
  onCopied?: () => void;
  emphasis?: boolean;
}

/** One value of an item, copyable; a secret one shows on demand. */
function Field({ label, value, secret = false, onCopied, emphasis }: FieldProps) {
  const reveal = useReveal();
  if (!value) return null;
  return (
    <DescriptionItem
      label={label}
      emphasis={emphasis}
      action={
        <>
          {secret && reveal.toggle}
          <CopyButton value={value} label={label} onCopied={onCopied} />
        </>
      }
    >
      {secret ? <SecretText value={value} revealed={reveal.revealed} /> : value}
    </DescriptionItem>
  );
}

function TotpField({ label, secret }: { label: string; secret: string }) {
  const t = usePassUiMessages();
  if (!secret.trim()) return null;
  return (
    <DescriptionItem
      label={label}
      action={<CopyButton value={currentTotp(secret)} label={t.items.fields.totp} />}
    >
      <TotpView secret={secret} />
    </DescriptionItem>
  );
}

function CustomFields({ fields }: { fields: CustomField[] }) {
  return fields.map((field) =>
    field.kind === 'totp' ? (
      <TotpField key={field.id} label={field.label} secret={field.value} />
    ) : (
      <Field
        key={field.id}
        label={field.label}
        value={field.value}
        secret={field.kind === 'hidden'}
      />
    ),
  );
}

function Websites({ urls }: { urls: string[] }) {
  const t = usePassUiMessages();
  const sites = urls.flatMap((url) => {
    const site = siteOf(url);
    return site ? [{ url, site }] : [];
  });
  if (sites.length === 0) return null;
  return (
    <DescriptionItem label={t.items.fields.websites}>
      <Stack gap="xs">
        {sites.map(({ url, site }) => (
          <TextLink
            key={url}
            external
            href={/^https?:\/\//i.test(url) ? url : `https://${url}`}
            aria-label={t.items.openWebsite(site.hostname)}
          >
            {site.hostname}
          </TextLink>
        ))}
      </Stack>
    </DescriptionItem>
  );
}

function PasswordHistory({ content }: { content: ItemContent }) {
  const t = usePassUiMessages();
  const formatDate = useFormatDate();
  const [open, setOpen] = useState(false);
  if (content.type !== 'login' || content.passwordHistory.length === 0) return null;
  return (
    <Stack gap="sm">
      <div>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t.items.hideHistory : t.items.passwordHistory(content.passwordHistory.length)}
        </Button>
      </div>
      {open && (
        <DescriptionList>
          {content.passwordHistory.map((entry) => (
            <Field
              key={`${entry.changedAt}-${entry.password}`}
              label={t.items.replacedOn(formatDate(entry.changedAt))}
              value={entry.password}
              secret
            />
          ))}
        </DescriptionList>
      )}
    </Stack>
  );
}

function Passkeys({ content }: { content: ItemContent }) {
  const t = usePassUiMessages();
  const formatDate = useFormatDate();
  if (content.type !== 'login' || content.passkeys.length === 0) return null;
  return (
    <Stack gap="sm">
      <SectionLabel>{t.items.fields.passkeys}</SectionLabel>
      <RowList>
        {content.passkeys.map((passkey) => (
          <RowListItem key={passkey.credentialId}>
            <RowColumns>
              <RowCell size="identity">
                <Identity
                  media={
                    <IconMark>
                      <FingerprintIcon />
                    </IconMark>
                  }
                  title={t.items.passkeyOf(passkey.userName || passkey.userDisplayName)}
                  description={`${passkey.rpId} · ${t.items.passkeyCreated(formatDate(passkey.createdAt))}`}
                />
              </RowCell>
            </RowColumns>
          </RowListItem>
        ))}
      </RowList>
    </Stack>
  );
}

export interface ItemDetailsProps {
  item: DecryptedItem;
  /** The vault it is in, as the client names it (a colour dot and a name). */
  vault?: ReactNode;
  /** A password copied (the generator's history keeps the generated ones). */
  onPasswordCopied?: (password: string) => void;
}

/** Everything an item holds, each value copyable, the secrets shown on demand. */
export function ItemDetails({ item, vault, onPasswordCopied }: ItemDetailsProps) {
  const t = usePassUiMessages();
  const formatDate = useFormatDate();
  const { content } = item;
  const f = t.items.fields;

  return (
    <Stack gap="lg">
      <DescriptionList>
        {vault && <DescriptionItem label={f.vault}>{vault}</DescriptionItem>}
        {content.type === 'login' && (
          <>
            <Field label={f.username} value={content.username} emphasis />
            <Field label={f.email} value={content.email} emphasis={!content.username} />
            <Field
              label={f.password}
              value={content.password}
              secret
              onCopied={() => onPasswordCopied?.(content.password)}
            />
            <TotpField label={f.totp} secret={content.totp} />
            <Websites urls={content.urls} />
          </>
        )}
        {content.type === 'card' && (
          <>
            <Field label={f.holder} value={content.holder} />
            <Field label={f.number} value={content.number} secret emphasis />
            {(content.expiryMonth || content.expiryYear) && (
              <Field
                label={f.expiry}
                value={[content.expiryMonth, content.expiryYear].filter(Boolean).join('/')}
              />
            )}
            <Field label={f.code} value={content.code} secret />
            <Field label={f.pin} value={content.pin} secret />
          </>
        )}
        {content.type === 'identity' && (
          <>
            <Field label={f.name} value={identityName(content)} emphasis />
            <Field label={f.email} value={content.email} />
            <Field label={f.phone} value={content.phone} />
            <Field label={f.company} value={content.company} />
            <Field
              label={f.address}
              value={[
                content.address1,
                content.address2,
                [content.postalCode, content.city].filter(Boolean).join(' '),
                content.state,
                content.country,
              ]
                .filter(Boolean)
                .join(', ')}
            />
          </>
        )}
        <CustomFields fields={content.fields} />
      </DescriptionList>
      {content.note && (
        <Stack gap="sm">
          <SectionLabel>{f.note}</SectionLabel>
          <InlineField value={content.note} onCommit={() => {}} readOnly multiline label={f.note} />
        </Stack>
      )}
      <Passkeys content={content} />
      <PasswordHistory content={content} />
      <Caption>
        {f.created} {formatDate(item.createdAt)} · {f.updated} {formatDate(item.updatedAt)}
      </Caption>
    </Stack>
  );
}

/** What a card looks like in a line: `•••• 4242`. */
export function cardLine(number: string): string {
  return number ? `•••• ${cardEnding(number)}` : '';
}

/** The host a login is for, for lines and titles. */
export function loginHost(content: ItemContent): string {
  return content.type === 'login' ? (content.urls.map(hostOf).find(Boolean) ?? '') : '';
}
