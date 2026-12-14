import {
  type CardContent,
  type CustomField,
  type CustomFieldKind,
  type DecryptedVault,
  type GeneratorOptions,
  type IdentityContent,
  type ItemContent,
  type LoginContent,
  newFieldId,
  parseTotp,
  siteTitle,
} from '@ismou-workspace/pass-contracts/vault';
import {
  Button,
  ColorDot,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ErrorAlert,
  FormField,
  FormGrid,
  IconButton,
  Inline,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SectionLabel,
  SelectButton,
  SelectOptions,
  SelectValue,
  Stack,
  Text,
  Textarea,
} from '@ismou-workspace/ui';
import { MagicWandIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { GeneratorPanel } from '../generator/generator-panel';
import { usePassUiMessages } from '../translations';
import { StrengthMeter, useReveal } from './item-parts';

export interface ItemFormProps {
  /** What the form starts from: an item's content, or a new one's. */
  initial: ItemContent;
  vaults: readonly DecryptedVault[];
  vaultId: string;
  generatorOptions: GeneratorOptions;
  onGeneratorOptionsChange: (options: GeneratorOptions) => void;
  /** A generated password put in the form, or copied: the history keeps it. */
  onGenerated?: (password: string) => void;
  onSubmit: (content: ItemContent, vaultId: string) => void;
  onCancel: () => void;
  pending: boolean;
  error: Error | null;
  /** A new item: its button says "Create". */
  creating?: boolean;
}

/** Another device saved the item since this one read it. */
function isConflict(error: Error | null): boolean {
  return error !== null && 'status' in error && error.status === 409;
}

type Errors = Partial<Record<'title' | 'totp' | 'expiryMonth' | 'expiryYear', string>>;

/** A password field: shown on demand, and maybe a generator beside it. */
function PasswordInput({
  id,
  value,
  onChange,
  generator,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  generator?: ReactNode;
}) {
  const reveal = useReveal();
  return (
    <Inline gap="xs">
      <Input
        id={id}
        type={reveal.revealed ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="new-password"
        spellCheck={false}
      />
      {reveal.toggle}
      {generator}
    </Inline>
  );
}

/** Creates or changes an item of any type. */
export function ItemForm({
  initial,
  vaults,
  vaultId: initialVaultId,
  generatorOptions,
  onGeneratorOptionsChange,
  onGenerated,
  onSubmit,
  onCancel,
  pending,
  error,
  creating = false,
}: ItemFormProps) {
  const t = usePassUiMessages();
  const f = t.items.fields;
  const form = t.items.form;
  const id = useId();
  const [content, setContent] = useState<ItemContent>(initial);
  const [vaultId, setVaultId] = useState(initialVaultId);
  const [errors, setErrors] = useState<Errors>({});
  const [generatorOpen, setGeneratorOpen] = useState(false);

  const update = (patch: Partial<ItemContent>) =>
    setContent((current) => ({ ...current, ...patch }) as ItemContent);
  const login = content.type === 'login' ? content : undefined;
  const card = content.type === 'card' ? content : undefined;
  const identity = content.type === 'identity' ? content : undefined;

  function text(
    field: keyof LoginContent | keyof CardContent | keyof IdentityContent | 'title',
    label: string,
    options: { type?: string; autoComplete?: string; inputMode?: 'numeric' } = {},
  ) {
    const value = (content as unknown as Record<string, unknown>)[field];
    return (
      <FormField label={label} htmlFor={`${id}-${field}`} error={errors[field as keyof Errors]}>
        <Input
          id={`${id}-${field}`}
          type={options.type ?? 'text'}
          inputMode={options.inputMode}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => update({ [field]: event.target.value } as Partial<ItemContent>)}
          autoComplete={options.autoComplete ?? 'off'}
          spellCheck={false}
        />
      </FormField>
    );
  }

  function setField(fieldId: string, patch: Partial<CustomField>) {
    update({
      fields: content.fields.map((field) =>
        field.id === fieldId ? { ...field, ...patch } : field,
      ),
    });
  }

  function addField(kind: CustomFieldKind) {
    update({ fields: [...content.fields, { id: newFieldId(), kind, label: '', value: '' }] });
  }

  function validate(): { content: ItemContent; errors: Errors } {
    const found: Errors = {};
    let next = content;
    if (next.type === 'login') {
      const urls = next.urls.map((url) => url.trim()).filter(Boolean);
      next = { ...next, urls };
      if (!next.title.trim() && urls[0]) next = { ...next, title: siteTitle(urls[0]) };
      if (next.totp.trim() && !parseTotp(next.totp)) found.totp = form.invalidTotp;
    }
    if (next.type === 'card') {
      if (next.expiryMonth && !/^(0[1-9]|1[0-2])$/.test(next.expiryMonth)) {
        found.expiryMonth = form.invalidMonth;
      }
      if (next.expiryYear && !/^\d{4}$/.test(next.expiryYear)) found.expiryYear = form.invalidYear;
    }
    if (!next.title.trim()) found.title = form.titleRequired;
    next = { ...next, fields: next.fields.filter((field) => field.label || field.value) };
    return { content: next, errors: found };
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validate();
    setErrors(checked.errors);
    if (Object.keys(checked.errors).length === 0) onSubmit(checked.content, vaultId);
  }

  const vaultOptions = vaults.map((vault) => ({
    value: vault.id,
    label: vault.content.name,
    icon: <ColorDot color={vault.content.color} />,
  }));
  const currentVault = vaultOptions.find((option) => option.value === vaultId);

  const generator = (
    <Popover open={generatorOpen} onOpenChange={setGeneratorOpen}>
      <PopoverTrigger asChild>
        <IconButton variant="ghost" size="icon-sm" label={form.generate} icon={<MagicWandIcon />} />
      </PopoverTrigger>
      <PopoverContent align="end">
        <GeneratorPanel
          options={generatorOptions}
          onOptionsChange={onGeneratorOptionsChange}
          onCopied={onGenerated}
          onUse={(password) => {
            update({ password } as Partial<ItemContent>);
            onGenerated?.(password);
            setGeneratorOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <Stack gap="md">
          {text('title', f.title)}
          {vaultOptions.length > 1 && currentVault && (
            <FormField label={f.vault} htmlFor={`${id}-vault`}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SelectButton id={`${id}-vault`} className="self-start">
                    <SelectValue option={currentVault} />
                  </SelectButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <SelectOptions
                    value={vaultId}
                    options={vaultOptions}
                    onValueChange={setVaultId}
                  />
                </DropdownMenuContent>
              </DropdownMenu>
            </FormField>
          )}
        </Stack>

        {login && (
          <Stack gap="md">
            {text('username', f.username, { autoComplete: 'off' })}
            {text('email', f.email, { type: 'email' })}
            <FormField label={f.password} htmlFor={`${id}-password`}>
              <PasswordInput
                id={`${id}-password`}
                value={login.password}
                onChange={(password) => update({ password } as Partial<ItemContent>)}
                generator={generator}
              />
            </FormField>
            <StrengthMeter
              password={login.password}
              userInputs={[login.username, login.email, login.title]}
            />
            <FormField
              label={f.totpSecret}
              htmlFor={`${id}-totp`}
              hint={form.totpHint}
              error={errors.totp}
            >
              <Input
                id={`${id}-totp`}
                value={login.totp}
                onChange={(event) => update({ totp: event.target.value } as Partial<ItemContent>)}
                autoComplete="off"
                spellCheck={false}
              />
            </FormField>
            <Stack gap="sm">
              <SectionLabel>{f.websites}</SectionLabel>
              {login.urls.map((url, index) => (
                // Addresses may repeat while typed: their place is their identity.
                <Inline key={index} gap="xs">
                  <Input
                    aria-label={f.websites}
                    type="url"
                    value={url}
                    placeholder={form.websitePlaceholder}
                    onChange={(event) =>
                      update({
                        urls: login.urls.map((current, at) =>
                          at === index ? event.target.value : current,
                        ),
                      } as Partial<ItemContent>)
                    }
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <IconButton
                    variant="ghost"
                    size="icon-sm"
                    label={form.removeWebsite}
                    icon={<TrashIcon />}
                    onClick={() =>
                      update({
                        urls: login.urls.filter((_, at) => at !== index),
                      } as Partial<ItemContent>)
                    }
                  />
                </Inline>
              ))}
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => update({ urls: [...login.urls, ''] } as Partial<ItemContent>)}
                >
                  <PlusIcon />
                  {form.addWebsite}
                </Button>
              </div>
            </Stack>
            {login.passkeys.length > 0 && (
              <Stack gap="sm">
                <SectionLabel>{f.passkeys}</SectionLabel>
                {login.passkeys.map((passkey) => (
                  <Inline key={passkey.credentialId} gap="xs" justify="between">
                    <Text>
                      {t.items.passkeyOf(passkey.userName)} · {passkey.rpId}
                    </Text>
                    <IconButton
                      variant="ghost"
                      size="icon-sm"
                      label={form.removePasskey}
                      icon={<TrashIcon />}
                      onClick={() =>
                        update({
                          passkeys: login.passkeys.filter(
                            (other) => other.credentialId !== passkey.credentialId,
                          ),
                        } as Partial<ItemContent>)
                      }
                    />
                  </Inline>
                ))}
              </Stack>
            )}
          </Stack>
        )}

        {card && (
          <Stack gap="md">
            {text('holder', f.holder, { autoComplete: 'off' })}
            {text('number', f.number, { inputMode: 'numeric' })}
            <FormGrid>
              {text('expiryMonth', f.expiryMonth, { inputMode: 'numeric' })}
              {text('expiryYear', f.expiryYear, { inputMode: 'numeric' })}
            </FormGrid>
            <FormGrid>
              {text('code', f.code, { inputMode: 'numeric' })}
              {text('pin', f.pin, { inputMode: 'numeric' })}
            </FormGrid>
          </Stack>
        )}

        {identity && (
          <Stack gap="md">
            <FormGrid>
              {text('firstName', f.firstName)}
              {text('lastName', f.lastName)}
            </FormGrid>
            {text('middleName', f.middleName)}
            <FormGrid>
              {text('email', f.email, { type: 'email' })}
              {text('phone', f.phone, { type: 'tel' })}
            </FormGrid>
            {text('company', f.company)}
            {text('address1', f.address1)}
            {text('address2', f.address2)}
            <FormGrid>
              {text('postalCode', f.postalCode)}
              {text('city', f.city)}
            </FormGrid>
            <FormGrid>
              {text('state', f.state)}
              {text('country', f.country)}
            </FormGrid>
          </Stack>
        )}

        <Stack gap="sm">
          {content.fields.length > 0 && <SectionLabel>{f.fields}</SectionLabel>}
          {content.fields.map((field) => (
            <Inline key={field.id} gap="xs">
              <Input
                aria-label={form.fieldLabel}
                placeholder={form.fieldLabel}
                value={field.label}
                onChange={(event) => setField(field.id, { label: event.target.value })}
                autoComplete="off"
              />
              <Input
                aria-label={form.fieldValue}
                placeholder={form.fieldKinds[field.kind]}
                type={field.kind === 'hidden' ? 'password' : 'text'}
                value={field.value}
                onChange={(event) => setField(field.id, { value: event.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
              <IconButton
                variant="ghost"
                size="icon-sm"
                label={form.removeField}
                icon={<TrashIcon />}
                onClick={() =>
                  update({ fields: content.fields.filter((other) => other.id !== field.id) })
                }
              />
            </Inline>
          ))}
          <div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm">
                  <PlusIcon />
                  {form.addField}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {(['text', 'hidden', 'totp'] as const).map((kind) => (
                  <DropdownMenuItem key={kind} onSelect={() => addField(kind)}>
                    {form.fieldKinds[kind]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </Stack>

        <FormField label={f.note} htmlFor={`${id}-note`}>
          <Textarea
            id={`${id}-note`}
            value={content.note}
            onChange={(event) => update({ note: event.target.value })}
          />
        </FormField>

        <ErrorAlert
          title={form.failed}
          error={isConflict(error) ? new Error(form.conflict) : error}
        />
        <div className="sticky bottom-0 border-t bg-background py-3">
          <Inline justify="end" gap="sm">
            <Button type="button" variant="outline" onClick={onCancel}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={pending}>
              {creating ? form.create : t.common.save}
            </Button>
          </Inline>
        </div>
      </form>
    </Stack>
  );
}
