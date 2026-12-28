import { useUndoable } from '@ismou-workspace/app-react';
import {
  useChangeSettings,
  useRememberGenerated,
  useSettings,
} from '@ismou-workspace/pass-contracts/client';
import {
  GeneratedPassword,
  GeneratorSettings,
  useGenerator,
  usePassUiMessages,
  useSecretClipboard,
} from '@ismou-workspace/pass-ui';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, GroupTitle, List, SecretRow, Surface } from '@ismou-workspace/ui';
import { ArrowsClockwiseIcon, CopyIcon, KeyIcon } from '@phosphor-icons/react';
import { useGeneratorOptions } from '../features/generator/use-generator-options';
import { usePassDialogs } from '../features/shell/pass-dialogs';
import { PassPage } from '../features/shell/pass-page';
import { useMessages } from '../translations';

export function GeneratorPage() {
  const t = useMessages();
  const g = t.generator;
  return (
    <PassPage place="generator">
      <div className="mx-auto grid max-w-160 grid-cols-1 gap-4">
        <Generator />
        <History title={g.recent} />
      </div>
    </PassPage>
  );
}

function Generator() {
  const t = useMessages();
  const ui = usePassUiMessages();
  const { done } = useUndoable();
  const { options, onOptionsChange, language } = useGeneratorOptions();
  const { password, regenerate } = useGenerator(options, language);
  const remember = useRememberGenerated();
  const dialogs = usePassDialogs();
  const copy = useSecretClipboard(() => done({ message: t.toasts.clipboardCleared }));
  return (
    <>
      <GeneratedPassword password={password}>
        <Button
          variant="ink"
          icon={CopyIcon}
          onClick={() =>
            void copy(password).then(() => {
              remember(password);
              done({ message: t.toasts.passwordCopied });
            })
          }
        >
          {t.generator.copy}
        </Button>
        <Button icon={ArrowsClockwiseIcon} onClick={regenerate}>
          {ui.generator.another}
        </Button>
        <Button icon={KeyIcon} onClick={() => dialogs.newItem('login', { password })}>
          {t.generator.saveLogin}
        </Button>
      </GeneratedPassword>
      <GeneratorSettings options={options} onChange={onOptionsChange} language={language} />
    </>
  );
}

function History({ title }: { title: string }) {
  const t = useMessages();
  const locale = useLocale();
  const { done } = useUndoable();
  const settings = useSettings();
  const change = useChangeSettings();
  const copy = useSecretClipboard(() => done({ message: t.toasts.clipboardCleared }));
  const history = settings.data?.content.generatorHistory ?? [];

  function clear() {
    change.mutate((current) => ({ ...current, generatorHistory: [] }), {
      onSuccess: () =>
        done({
          message: t.generator.cleared,
          undo: () =>
            change.mutateAsync((current) => ({
              ...current,
              generatorHistory: history,
            })),
        }),
    });
  }

  return (
    <section className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <GroupTitle className="pt-0 pb-0">{title}</GroupTitle>
        {history.length > 0 && (
          <Button size="small" onClick={clear}>
            {t.generator.clear}
          </Button>
        )}
      </div>
      {history.length === 0 ? (
        <p>{t.generator.empty}</p>
      ) : (
        <Surface>
          <List>
            {history.map((entry) => (
              <li key={`${entry.createdAt}-${entry.password}`}>
                <SecretRow
                  label={`${entry.site || t.generator.noSite}, ${new Date(entry.createdAt).toLocaleDateString(locale)}`}
                  value={entry.password}
                  onCopy={async (value) => {
                    await copy(value);
                    done({ message: t.toasts.passwordCopied });
                  }}
                />
              </li>
            ))}
          </List>
        </Surface>
      )}
    </section>
  );
}
