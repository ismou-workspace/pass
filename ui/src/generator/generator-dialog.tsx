import type { GeneratorOptions, PassphraseLanguage } from '@ismou-workspace/pass-contracts/vault';
import { Button, Dialog } from '@ismou-workspace/ui';
import { usePassUiMessages } from '../translations';
import { GeneratedPassword, GeneratorSettings, useGenerator } from './generator-panel';

export interface GeneratorDialogProps {
  options: GeneratorOptions;
  onOptionsChange: (options: GeneratorOptions) => void;
  language: PassphraseLanguage;
  onUse: (password: string) => void;
  onClose: () => void;
}

/** Makes a password for a field. */
export function GeneratorDialog({
  options,
  onOptionsChange,
  language,
  onUse,
  onClose,
}: GeneratorDialogProps) {
  const t = usePassUiMessages();
  const { password, regenerate } = useGenerator(options, language);
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t.generator.title}
      actions={
        <>
          <Button onClick={regenerate}>{t.generator.another}</Button>
          <Button variant="ink" onClick={() => onUse(password)}>
            {t.generator.use}
          </Button>
        </>
      }
    >
      <GeneratedPassword password={password} />
      <GeneratorSettings options={options} onChange={onOptionsChange} language={language} />
    </Dialog>
  );
}
