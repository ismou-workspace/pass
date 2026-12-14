import { useAppSession } from '@ismou-workspace/app-react';
import {
  useChangeSettings,
  useDevicePin,
  useForgetAllPins,
  useRemovePin,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import {
  Button,
  CheckboxField,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  FormField,
  IconButton,
  Inline,
  Input,
  PageHeader,
  Panel,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  SelectButton,
  SelectOptions,
  SelectValue,
  SettingsSection,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { XIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import {
  AUTO_LOCK_CHOICES,
  browserPinStore,
  readAutoLockMinutes,
  writeAutoLockMinutes,
} from '../features/lock/device-stores';
import { ChromeLogo, FirefoxLogo } from '../features/settings/browser-icons';
import {
  ChangePasswordDialog,
  DeleteEverythingDialog,
  NewRecoveryKeyDialog,
  PinDialog,
} from '../features/settings/security-dialogs';
import { ExportDialog, ImportDialog } from '../features/transfer/transfer-dialogs';
import { useMessages } from '../translations';

/** Where the extension's builds are published: each release of Pass attaches them. */
const RELEASES_PAGE = 'https://github.com/ismou-workspace/pass/releases/latest';
const LATEST_RELEASE_API = 'https://api.github.com/repos/ismou-workspace/pass/releases/latest';

type ExtensionBrowser = 'chrome' | 'firefox';

/** The latest release's build for a browser (Firefox: its signed add-on when there is one). */
async function latestBuild(browser: ExtensionBrowser): Promise<string | undefined> {
  const response = await fetch(LATEST_RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) return undefined;
  const release = (await response.json()) as {
    assets?: { name: string; browser_download_url: string }[];
  };
  const assets = release.assets ?? [];
  const suffixes = browser === 'firefox' ? ['-firefox.xpi', '-firefox.zip'] : ['-chrome.zip'];
  for (const suffix of suffixes) {
    const found = assets.find((asset) => asset.name.endsWith(suffix));
    if (found) return found.browser_download_url;
  }
  return undefined;
}

/** The extension, one button per browser: each takes the latest release's build. */
function ExtensionSection() {
  const s = useMessages().settings.extension;
  const [loading, setLoading] = useState<ExtensionBrowser>();
  const get = async (browser: ExtensionBrowser) => {
    setLoading(browser);
    try {
      window.location.href = (await latestBuild(browser).catch(() => undefined)) ?? RELEASES_PAGE;
    } finally {
      setLoading(undefined);
    }
  };
  return (
    <SettingsSection title={s.title} description={s.description}>
      <Inline gap="sm" wrap>
        <Button
          variant="outline"
          loading={loading === 'firefox'}
          onClick={() => void get('firefox')}
        >
          <FirefoxLogo />
          {s.firefox}
        </Button>
        <Button variant="outline" loading={loading === 'chrome'} onClick={() => void get('chrome')}>
          <ChromeLogo />
          {s.chrome}
        </Button>
      </Inline>
    </SettingsSection>
  );
}

function UnlockSection() {
  const t = useMessages();
  const s = t.settings.unlock;
  const { account } = useAppSession();
  const store = useMemo(() => browserPinStore(account.id), [account.id]);
  const pin = useDevicePin(store);
  const remove = useRemovePin(store);
  const forgetAll = useForgetAllPins(store);
  const [settingPin, setSettingPin] = useState(false);
  const [minutes, setMinutes] = useState(readAutoLockMinutes);
  const options = AUTO_LOCK_CHOICES.map((choice) => ({
    value: String(choice),
    label: s.minutes(choice),
  }));
  const current = options.find((option) => option.value === String(minutes));

  return (
    <SettingsSection title={s.title} description={s.description}>
      <Stack gap="lg">
        <Stack gap="sm">
          <Text strong>{s.pin}</Text>
          <Text muted>{pin.data ? s.pinOn : s.pinDescription}</Text>
          <Inline gap="sm" wrap>
            <Button variant="outline" onClick={() => setSettingPin(true)}>
              {pin.data ? s.changePin : s.setPin}
            </Button>
            {pin.data && (
              <Button variant="ghost" loading={remove.isPending} onClick={() => remove.mutate()}>
                {s.removePin}
              </Button>
            )}
          </Inline>
        </Stack>
        <FormField label={s.autoLock} htmlFor="auto-lock" hint={s.autoLockDescription}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SelectButton id="auto-lock" className="self-start">
                {current && <SelectValue option={current} />}
              </SelectButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <SelectOptions
                value={String(minutes)}
                options={options}
                onValueChange={(value) => {
                  writeAutoLockMinutes(Number(value));
                  setMinutes(Number(value));
                }}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </FormField>
        <Stack gap="sm">
          <Text muted>{s.forgetPinsDescription}</Text>
          <div>
            <Button
              variant="outline"
              loading={forgetAll.isPending}
              onClick={() => forgetAll.mutate()}
            >
              {s.forgetPins}
            </Button>
          </div>
        </Stack>
        <ErrorAlert title={s.pinFailed} error={remove.error ?? forgetAll.error} />
      </Stack>
      <PinDialog store={store} open={settingPin} onOpenChange={setSettingPin} />
    </SettingsSection>
  );
}

function PasswordSection() {
  const t = useMessages();
  const p = t.settings.password;
  const [changing, setChanging] = useState(false);
  const [newKit, setNewKit] = useState(false);
  return (
    <SettingsSection title={p.title} description={p.description}>
      <Inline gap="sm" wrap>
        <Button variant="outline" onClick={() => setChanging(true)}>
          {p.change}
        </Button>
        <Button variant="outline" onClick={() => setNewKit(true)}>
          {p.newKit}
        </Button>
      </Inline>
      <ChangePasswordDialog open={changing} onOpenChange={setChanging} />
      <NewRecoveryKeyDialog open={newKit} onOpenChange={setNewKit} />
    </SettingsSection>
  );
}

function AutofillSection() {
  const t = useMessages();
  const a = t.settings.autofill;
  const { account } = useAppSession();
  const settings = useSettings();
  const change = useChangeSettings();
  const saved = settings.data?.content;
  const [email, setEmail] = useState<string>();
  const shownEmail = email ?? saved?.signUpEmail ?? '';

  return (
    <SettingsSection title={a.title} description={a.description}>
      <Stack gap="lg">
        <FormField
          label={a.signUpEmail}
          htmlFor="sign-up-email"
          hint={a.signUpEmailHint(account.email)}
        >
          <Inline gap="sm">
            <Input
              id="sign-up-email"
              type="email"
              placeholder={account.email}
              value={shownEmail}
              onChange={(event) => setEmail(event.target.value)}
            />
            <Button
              variant="outline"
              disabled={email === undefined || email === saved?.signUpEmail}
              loading={change.isPending}
              onClick={() =>
                change.mutate((current) => ({ ...current, signUpEmail: shownEmail.trim() }), {
                  onSuccess: () => setEmail(undefined),
                })
              }
            >
              {t.common.save}
            </Button>
          </Inline>
        </FormField>
        <Stack gap="sm">
          <Text strong>{a.neverSave}</Text>
          {!saved || saved.neverSave.length === 0 ? (
            <Text muted>{a.neverSaveEmpty}</Text>
          ) : (
            <RowList>
              {saved.neverSave.map((site) => (
                <RowListItem key={site}>
                  <RowColumns>
                    <RowCell>{site}</RowCell>
                  </RowColumns>
                  <RowAction>
                    <IconButton
                      variant="ghost"
                      size="icon-sm"
                      label={a.removeSite(site)}
                      icon={<XIcon />}
                      onClick={() =>
                        change.mutate((current) => ({
                          ...current,
                          neverSave: current.neverSave.filter((other) => other !== site),
                        }))
                      }
                    />
                  </RowAction>
                </RowListItem>
              ))}
            </RowList>
          )}
        </Stack>
        <CheckboxField
          id="site-icons"
          label={a.siteIcons}
          description={a.siteIconsHint}
          checked={saved?.siteIcons ?? true}
          disabled={!saved}
          onCheckedChange={(checked) =>
            change.mutate((current) => ({ ...current, siteIcons: checked === true }))
          }
        />
        <ErrorAlert title={a.failed} error={change.error} />
      </Stack>
    </SettingsSection>
  );
}

/** How Pass unlocks, fills and keeps the vault. */
export function SettingsPage() {
  const t = useMessages();
  const s = t.settings;
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <Panel className="flex-1">
      <div className="h-full min-h-0 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="xl" className="max-w-3xl px-(--frame-gutter) pt-8 pb-12">
          <PageHeader title={t.views.settings} description={s.description} />
          <ExtensionSection />
          <UnlockSection />
          <PasswordSection />
          <AutofillSection />
          <SettingsSection title={s.transfer.title} description={s.transfer.description}>
            <Inline gap="sm" wrap>
              <Button variant="outline" onClick={() => setImporting(true)}>
                {s.transfer.import}
              </Button>
              <Button variant="outline" onClick={() => setExporting(true)}>
                {s.transfer.export}
              </Button>
            </Inline>
          </SettingsSection>
          <SettingsSection title={s.danger.title} description={s.danger.description} tone="danger">
            <div>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                {s.danger.delete}
              </Button>
            </div>
          </SettingsSection>
        </Stack>
      </div>
      <ImportDialog open={importing} onOpenChange={setImporting} />
      <ExportDialog open={exporting} onOpenChange={setExporting} />
      <DeleteEverythingDialog open={deleting} onOpenChange={setDeleting} />
    </Panel>
  );
}
