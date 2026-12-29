import {
  CUSTOM_FIELD_KINDS,
  type CustomField,
  type CustomFieldKind,
  type DecryptedVault,
  type GeneratorOptions,
  type ItemContent,
  newFieldId,
  type PassphraseLanguage,
  parseTotp,
  siteTitle,
} from '@ismou-workspace/pass-contracts/vault';
import { Button, Field, IconButton, Menu, More, PassLine, TextArea } from '@ismou-workspace/ui';
import { DiceFiveIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { GeneratorDialog } from '../generator/generator-dialog';
import { usePassUiMessages } from '../translations';
import { VaultSelect } from '../vaults/vault-select';
import { PasswordStrength } from './item-parts';

export interface ItemFormProps {
  /** Names the form, for the button outside it that submits. */
  id: string;
  initial: ItemContent;
  vaults: readonly DecryptedVault[];
  vaultId: string;
  /** Every change, to keep a draft or know that something was typed. */
  onChange?: ((content: ItemContent, vaultId: string) => void) | undefined;
  onSubmit: (content: ItemContent, vaultId: string) => void;
  /** A new password shows from the start. */
  showPassword?: boolean;
  generator: {
    options: GeneratorOptions;
    onOptionsChange: (options: GeneratorOptions) => void;
    language: PassphraseLanguage;
    /** A generated password put in the form: the history keeps it. */
    onUsed?: ((password: string) => void) | undefined;
  };
}

type Errors = Partial<Record<'title' | 'totp' | 'expiryMonth' | 'expiryYear', string>>;
type Key = string;

/** The fields of an item, of any type. Its buttons are its caller's. */
export function ItemForm({
  id,
  initial,
  vaults,
  vaultId: initialVaultId,
  onChange,
  onSubmit,
  showPassword,
  generator,
}: ItemFormProps) {
  const t = usePassUiMessages();
  const f = t.items.fields;
  const form = t.form;
  const [content, setContent] = useState<ItemContent>(initial);
  const [vaultId, setVaultId] = useState(initialVaultId);
  const [errors, setErrors] = useState<Errors>({});
  const [generating, setGenerating] = useState(false);
  const values = content as unknown as Record<Key, string>;

  function change(next: ItemContent, vault = vaultId) {
    setContent(next);
    onChange?.(next, vault);
  }
  const update = (patch: Record<Key, unknown>) => change({ ...content, ...patch } as ItemContent);

  const text = (
    key: Key,
    label: string,
    options: {
      type?: string;
      inputMode?: 'numeric';
      maxLength?: number;
      help?: string;
      placeholder?: string;
    } = {},
  ) => (
    <Field
      key={key}
      label={label}
      {...options}
      error={errors[key as keyof Errors]}
      value={values[key] ?? ''}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => update({ [key]: event.target.value })}
    />
  );
  const hidden = (key: Key, label: string) => (
    <Field
      key={key}
      label={label}
      type="password"
      autoComplete="new-password"
      value={values[key] ?? ''}
      onChange={(event) => update({ [key]: event.target.value })}
    />
  );
  const note = (
    <TextArea
      label={f.note}
      maxLength={50_000}
      value={content.note}
      onChange={(event) => update({ note: event.target.value })}
    />
  );

  const setField = (fieldId: string, patch: Partial<CustomField>) =>
    update({
      fields: content.fields.map((field) =>
        field.id === fieldId ? { ...field, ...patch } : field,
      ),
    });
  const addField = (kind: CustomFieldKind) =>
    update({ fields: [...content.fields, { id: newFieldId(), kind, label: '', value: '' }] });

  const others = (
    <div className="grid gap-3">
      {content.fields.length > 0 && <b className="font-medium">{form.otherFields}</b>}
      {content.fields.map((field) => (
        <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
          <Field
            label={form.fieldName}
            maxLength={200}
            value={field.label}
            autoComplete="off"
            onChange={(event) => setField(field.id, { label: event.target.value })}
          />
          <Field
            label={`${form.fieldValue} (${form.fieldTypes[field.kind]})`}
            type={field.kind === 'hidden' ? 'password' : 'text'}
            value={field.value}
            autoComplete={field.kind === 'hidden' ? 'new-password' : 'off'}
            spellCheck={false}
            onChange={(event) => setField(field.id, { value: event.target.value })}
          />
          <IconButton
            type="button"
            icon={XIcon}
            label={form.removeField}
            className="self-end"
            onClick={() =>
              update({ fields: content.fields.filter((other) => other.id !== field.id) })
            }
          />
        </div>
      ))}
      {content.fields.length < 100 && (
        <Menu
          trigger={
            <Button type="button" size="small" icon={PlusIcon} className="justify-self-start">
              {form.addField}
            </Button>
          }
          items={CUSTOM_FIELD_KINDS.map((kind) => ({
            id: kind,
            label: form.fieldTypes[kind],
            onSelect: () => addField(kind),
          }))}
        />
      )}
    </div>
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    let next = content;
    if (next.type === 'login') {
      const urls = next.urls.map((url) => url.trim()).filter(Boolean);
      next = { ...next, urls };
      if (!next.title.trim() && urls[0]) next = { ...next, title: siteTitle(urls[0]) };
      if (next.totp.trim() && !parseTotp(next.totp)) found.totp = form.invalidKey;
    }
    if (next.type === 'card') {
      if (next.expiryMonth && !/^(0[1-9]|1[0-2])$/.test(next.expiryMonth)) {
        found.expiryMonth = form.invalidMonth;
      }
      if (next.expiryYear && !/^\d{4}$/.test(next.expiryYear)) found.expiryYear = form.invalidYear;
    }
    if (!next.title.trim()) found.title = form.titleRequired;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSubmit({ ...next, fields: next.fields.filter((one) => one.label || one.value) }, vaultId);
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }

  return (
    <>
      <form id={id} noValidate onSubmit={submit} onKeyDown={onKeyDown} className="grid gap-4">
        {text('title', f.title, { maxLength: 500, placeholder: form.titleExample[content.type] })}

        {content.type === 'login' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {text('username', f.username)}
              {text('email', f.email, { type: 'email' })}
            </div>
            <Field
              label={f.password}
              type="password"
              autoComplete="new-password"
              value={content.password}
              defaultShown={showPassword}
              onChange={(event) => update({ password: event.target.value })}
              end={
                <IconButton
                  type="button"
                  icon={DiceFiveIcon}
                  label={form.generate}
                  onClick={() => setGenerating(true)}
                />
              }
            />
            <PasswordStrength
              password={content.password}
              inputs={[content.username, content.email, content.title]}
            />
            <div className="grid gap-2">
              {(content.urls.length > 0 ? content.urls : ['']).map((url, index) => (
                // Addresses may repeat while typed: their place is their identity.
                <Field
                  key={index}
                  label={f.site}
                  inputMode="url"
                  placeholder={form.siteExample}
                  value={url}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    const urls = content.urls.length > 0 ? [...content.urls] : [''];
                    urls[index] = event.target.value;
                    update({ urls });
                  }}
                  end={
                    content.urls.length > 0 && (
                      <IconButton
                        type="button"
                        icon={XIcon}
                        label={form.removeSite}
                        onClick={() =>
                          update({ urls: content.urls.filter((_, at) => at !== index) })
                        }
                      />
                    )
                  }
                />
              ))}
              {content.urls.length < 50 && (
                <Button
                  type="button"
                  size="small"
                  icon={PlusIcon}
                  className="justify-self-start"
                  onClick={() =>
                    update({ urls: [...(content.urls.length ? content.urls : ['']), ''] })
                  }
                >
                  {form.addSite}
                </Button>
              )}
            </div>
          </>
        )}

        {content.type === 'card' && (
          <>
            {text('holder', f.holder)}
            {text('number', f.number, { inputMode: 'numeric', maxLength: 40 })}
            <div className="grid grid-cols-2 gap-3">
              {text('expiryMonth', f.expiryMonth, { inputMode: 'numeric', maxLength: 2 })}
              {text('expiryYear', f.expiryYear, { inputMode: 'numeric', maxLength: 4 })}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {hidden('code', f.securityCode)}
              {hidden('pin', f.pin)}
            </div>
          </>
        )}

        {content.type === 'identity' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {text('firstName', f.firstName)}
              {text('lastName', f.lastName)}
            </div>
            {text('email', f.email, { type: 'email' })}
            {text('phone', f.phone, { type: 'tel' })}
            {text('address1', f.address)}
            <div className="grid grid-cols-2 gap-3">
              {text('postalCode', f.postalCode)}
              {text('city', f.city)}
            </div>
          </>
        )}

        {content.type === 'note' && note}

        {vaults.length > 1 && (
          <VaultSelect
            vaults={vaults}
            value={vaultId}
            onChange={(next) => {
              setVaultId(next);
              change(content, next);
            }}
          />
        )}

        <More label={form.more[content.type]} {...(errors.totp && { open: true })}>
          {content.type === 'login' && (
            <>
              {text('totp', form.setupKey, { help: form.setupKeyHint })}
              {content.passkeys.map((passkey) => (
                <PassLine
                  key={passkey.credentialId}
                  label={f.passkey}
                  value={`${passkey.userName || passkey.rpId} · ${passkey.rpId}`}
                >
                  <IconButton
                    type="button"
                    icon={XIcon}
                    label={form.removePasskey}
                    onClick={() =>
                      update({
                        passkeys: content.passkeys.filter(
                          (other) => other.credentialId !== passkey.credentialId,
                        ),
                      })
                    }
                  />
                </PassLine>
              ))}
              {note}
            </>
          )}
          {content.type === 'card' && note}
          {content.type === 'identity' && (
            <>
              {text('middleName', f.middleName)}
              {text('company', f.company)}
              {text('address2', f.address2)}
              {text('state', f.region)}
              {text('country', f.country)}
              {note}
            </>
          )}
          {others}
        </More>
      </form>
      {generating && (
        <GeneratorDialog
          options={generator.options}
          onOptionsChange={generator.onOptionsChange}
          language={generator.language}
          onClose={() => setGenerating(false)}
          onUse={(password) => {
            update({ password });
            generator.onUsed?.(password);
            setGenerating(false);
          }}
        />
      )}
    </>
  );
}
