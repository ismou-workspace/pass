import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import type { ExtensionBuilds } from '@ismou-workspace/pass-contracts';
import { fetchExtensionBuilds } from '@ismou-workspace/pass-contracts/client';
import {
  Button,
  linkStyles,
  Notice,
  SettingGroup,
  SettingRow,
  Skeleton,
} from '@ismou-workspace/ui';
import { useQuery } from '@tanstack/react-query';
import { useMessages } from '../../translations';

type Browser = ExtensionBuilds['builds'][number]['browser'];

const BROWSERS: Browser[] = ['firefox', 'chrome'];

/** The extension, downloaded from one's own server, and how to add it to a browser. */
export function ExtensionPage() {
  const t = useMessages();
  const m = t.extension;
  const { coreUrl } = useAppSession();
  const { done } = useUndoable();
  const builds = useQuery({
    queryKey: ['extension-builds'],
    queryFn: ({ signal }) => fetchExtensionBuilds(signal),
  });

  if (builds.isPending) return <Skeleton className="h-40 rounded-box" />;
  if (builds.isError) {
    return (
      <Notice
        tone="warning"
        title={m.failedTitle}
        action={{ label: t.common.retry, onAct: () => void builds.refetch() }}
      >
        {m.failedText}
      </Notice>
    );
  }
  const { version } = builds.data;
  return (
    <>
      <SettingGroup>
        {BROWSERS.map((browser) => {
          const build = builds.data.builds.find((one) => one.browser === browser);
          const text = browser === 'firefox' ? m.firefoxText(version) : m.chromeText(version);
          return (
            <SettingRow
              key={browser}
              title={browser === 'firefox' ? m.firefox : m.chrome}
              detail={build ? text : m.unavailable}
              end={
                build && (
                  <a
                    className={linkStyles}
                    href={`/api/extension-builds/${encodeURIComponent(build.file)}`}
                    download={build.file}
                  >
                    {m.download}
                  </a>
                )
              }
            />
          );
        })}
      </SettingGroup>
      <p className="px-7 text-small">{m.fromServer}</p>
      {BROWSERS.map((browser) => (
        <SettingGroup key={browser} label={browser === 'firefox' ? m.firefox : m.chrome}>
          <SettingRow
            key="file"
            title={`1. ${m.stepFile}`}
            detail={browser === 'firefox' ? m.stepFirefox : m.stepChrome}
          />
        </SettingGroup>
      ))}
      <SettingGroup>
        <SettingRow
          key="address"
          title={`2. ${m.stepAddress}`}
          detail={coreUrl}
          end={
            <Button
              size="small"
              onClick={() =>
                void navigator.clipboard
                  .writeText(coreUrl)
                  .then(() => done({ message: m.addressCopied }))
              }
            >
              {m.copy}
            </Button>
          }
        />
        <SettingRow key="unlock" title={`3. ${m.stepUnlock}`} detail={m.stepUnlockText} />
      </SettingGroup>
      <p className="px-7 text-small">{m.options}</p>
    </>
  );
}
