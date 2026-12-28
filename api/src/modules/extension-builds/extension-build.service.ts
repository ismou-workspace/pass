import { EXTENSION_BROWSERS, type ExtensionBuilds } from '@ismou-workspace/pass-contracts';
import {
  fetchFromPublicWeb,
  type Logger,
  type PublicWebRequest,
} from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { FetchPublic } from '../site-icons/site-icon.service';

/* The browser extension's builds, attached to Pass' latest release on GitHub. */

const REPOSITORY = 'ismou-workspace/pass';
const LATEST_RELEASE = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const DOWNLOADS = `https://github.com/${REPOSITORY}/releases/download/`;
const CLIENT = 'Ismou Pass extension builds';
const TTL_MS = 60 * 60 * 1000;
const RELEASE_MAX_BYTES = 1024 * 1024;
const BUILD_MAX_BYTES = 20 * 1024 * 1024;
/** `ismou-pass-1.0.0-chrome.zip`, `ismou-pass-1.0.0-firefox.xpi`: what a release attaches. */
const BUILD_NAME = /^ismou-pass-(\d+\.\d+\.\d+)-(?:(chrome)\.zip|(firefox)\.xpi)$/;

const ReleaseSchema = z.object({
  tag_name: z.string(),
  assets: z.array(z.object({ name: z.string(), browser_download_url: z.string() })),
});

type Browser = (typeof EXTENSION_BROWSERS)[number];

interface Release {
  builds: ExtensionBuilds;
  /** By file name. */
  files: Map<string, { browser: Browser; address: string }>;
}

export interface ExtensionBuildFile {
  browser: Browser;
  body: Buffer;
}

export interface ExtensionBuildServiceOptions {
  fetchPublic?: FetchPublic;
  now?: () => Date;
  logger?: Logger;
}

/** One value by key, kept `TTL_MS`; asked at once, it is fetched once. Failures aren't kept. */
function cached<Value>(now: () => Date) {
  const kept = new Map<string, { value: Promise<Value>; until: number }>();
  return {
    get(key: string, load: () => Promise<Value>): Promise<Value> {
      const time = now().getTime();
      const found = kept.get(key);
      if (found && found.until > time) return found.value;
      const value = load();
      kept.set(key, { value, until: time + TTL_MS });
      value.catch(() => kept.delete(key));
      return value;
    },
    /** Drops every key but these. */
    keepOnly(keys: ReadonlyMap<string, unknown>): void {
      for (const key of kept.keys()) if (!keys.has(key)) kept.delete(key);
    },
  };
}

function releaseOf(json: unknown): Release {
  const { tag_name, assets } = ReleaseSchema.parse(json);
  const files: Release['files'] = new Map();
  const versions: Partial<Record<Browser, string>> = {};
  for (const { name, browser_download_url: address } of assets) {
    const [, version, chrome, firefox] = BUILD_NAME.exec(name) ?? [];
    const browser = (chrome ?? firefox) as Browser | undefined;
    if (!browser || !version || !address.startsWith(DOWNLOADS)) continue;
    files.set(name, { browser, address });
    versions[browser] = version;
  }
  return {
    files,
    builds: {
      // The extension's own version, which a release refreshing the app alone doesn't raise.
      version: versions.chrome ?? versions.firefox ?? tag_name.replace(/^v/, ''),
      builds: EXTENSION_BROWSERS.flatMap((browser) =>
        [...files]
          .filter(([, file]) => file.browser === browser)
          .map(([file]) => ({ browser, file })),
      ),
    },
  };
}

/**
 * The latest release's builds, fetched by the server: GitHub learns its address, never an
 * account's. The list and the files are kept in memory an hour.
 */
export function createExtensionBuildService({
  fetchPublic = fetchFromPublicWeb,
  now = () => new Date(),
  logger,
}: ExtensionBuildServiceOptions = {}) {
  const releases = cached<Release>(now);
  const downloads = cached<Buffer>(now);

  async function fromGitHub(address: string, request: Omit<PublicWebRequest, 'client'>) {
    const response = await fetchPublic(address, { ...request, client: CLIENT });
    if (response.url.protocol !== 'https:') throw new Error('Not answered over HTTPS.');
    return response.body;
  }

  /** 502 when GitHub didn't give what was asked. */
  async function answered<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (error) {
      logger?.warn({ failure: String(error) }, 'The extension was not fetched from GitHub');
      throw new HTTPException(502, { message: 'The extension couldn’t be downloaded.' });
    }
  }

  const latest = () =>
    answered(
      releases.get('latest', async () => {
        const body = await fromGitHub(LATEST_RELEASE, {
          accept: 'application/vnd.github+json',
          contentTypes: new Set(['application/json']),
          maxBytes: RELEASE_MAX_BYTES,
        });
        const release = releaseOf(JSON.parse(body.toString('utf8')));
        downloads.keepOnly(release.files);
        return release;
      }),
    );

  return {
    async list(): Promise<ExtensionBuilds> {
      return (await latest()).builds;
    },

    /** A build of the list, by its file name; no other. */
    async file(name: string): Promise<ExtensionBuildFile> {
      const file = (await latest()).files.get(name);
      if (!file) throw new HTTPException(404, { message: 'No such build.' });
      const body = await answered(
        downloads.get(name, () =>
          fromGitHub(file.address, {
            accept: 'application/octet-stream',
            maxBytes: BUILD_MAX_BYTES,
            timeoutMs: 60_000,
          }),
        ),
      );
      return { browser: file.browser, body };
    },
  };
}

export type ExtensionBuildService = ReturnType<typeof createExtensionBuildService>;
