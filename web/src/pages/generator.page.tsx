import {
  useChangeSettings,
  useRememberGenerated,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import type { GeneratedPassword } from '@ismou-workspace/pass-contracts/vault';
import { CopyButton, GeneratorPanel, SecretText, useReveal } from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  Card,
  CardContent,
  EntityMenu,
  EntityMenuButton,
  PageHeader,
  Panel,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  SettingsSection,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { CopyIcon } from '@phosphor-icons/react';
import { useGeneratorOptions } from '../features/generator/use-generator-options';
import { useMessages } from '../translations';

function HistoryRow({ entry }: { entry: GeneratedPassword }) {
  const t = useMessages();
  const locale = useLocale();
  const reveal = useReveal();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(entry.createdAt),
  );
  return (
    <EntityMenu
      label={t.items.actionsFor(t.generator.usedOn(entry.site, date))}
      actions={[
        {
          id: 'copy',
          label: t.items.actions.copyPassword,
          icon: <CopyIcon />,
          onSelect: () => void navigator.clipboard.writeText(entry.password),
        },
      ]}
    >
      <RowListItem>
        <RowColumns>
          <RowCell>
            <Stack gap="xs">
              <SecretText value={entry.password} revealed={reveal.revealed} />
              <Caption>{t.generator.usedOn(entry.site, date)}</Caption>
            </Stack>
          </RowCell>
        </RowColumns>
        <RowAction>
          {reveal.toggle}
          <CopyButton value={entry.password} label={t.views.generator} />
          <EntityMenuButton />
        </RowAction>
      </RowListItem>
    </EntityMenu>
  );
}

/** The generator, and the passwords it made that were used lately. */
export function GeneratorPage() {
  const t = useMessages();
  const [options, setOptions] = useGeneratorOptions();
  const remember = useRememberGenerated();
  const settings = useSettings();
  const change = useChangeSettings();
  const history = settings.data?.content.generatorHistory ?? [];

  return (
    <Panel className="flex-1">
      <div className="h-full min-h-0 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="xl" className="max-w-2xl px-(--frame-gutter) pt-8 pb-12">
          <PageHeader title={t.views.generator} description={t.generator.description} />
          <Card>
            <CardContent>
              <GeneratorPanel
                options={options}
                onOptionsChange={setOptions}
                onCopied={(password) => remember(password)}
              />
            </CardContent>
          </Card>
          <SettingsSection title={t.generator.history} description={t.generator.historyDescription}>
            {history.length === 0 ? (
              <Text muted>{t.generator.noHistory}</Text>
            ) : (
              <Stack gap="md">
                <RowList>
                  {history.map((entry) => (
                    <HistoryRow key={entry.createdAt + entry.password} entry={entry} />
                  ))}
                </RowList>
                <div>
                  <Button
                    variant="outline"
                    loading={change.isPending}
                    onClick={() =>
                      change.mutate((current) => ({ ...current, generatorHistory: [] }))
                    }
                  >
                    {t.generator.clearHistory}
                  </Button>
                </div>
              </Stack>
            )}
          </SettingsSection>
        </Stack>
      </div>
    </Panel>
  );
}
