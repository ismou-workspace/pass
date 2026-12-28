import { fillPath } from '@ismou-workspace/contracts';
import { ExtensionBuildsSchema, PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { PublicWebError } from '@ismou-workspace/server-kit';
import { describe, expect, it } from 'vitest';
import type { FetchPublic } from '../src/modules/site-icons/site-icon.service';
import { ADA, createPassTest, json } from './support/pass-test-app';

const DOWNLOADS = 'https://github.com/ismou-workspace/pass/releases/download/v1.0.1';
const CHROME = 'ismou-pass-1.0.0-chrome.zip';
const FIREFOX = 'ismou-pass-1.0.1-firefox.xpi';

const asset = (name: string, address = `${DOWNLOADS}/${name}`) => ({
  name,
  browser_download_url: address,
});

const RELEASE = {
  tag_name: 'v1.0.1',
  assets: [
    asset(FIREFOX),
    asset(CHROME),
    asset('ismou-pass-1.0.1.tar.gz'),
    // Named as a build, but not of the project's releases.
    asset('ismou-pass-9.9.9-chrome.zip', 'https://example.com/build.zip'),
  ],
};

/** GitHub, as far as the server sees it; `down` stops it answering. */
function createGitHub() {
  const github = { down: false, asked: [] as string[], fetch: undefined as unknown as FetchPublic };
  github.fetch = async (address) => {
    github.asked.push(address);
    if (github.down) throw new PublicWebError('It took too long.');
    const listing = address.startsWith('https://api.github.com/');
    return {
      url: new URL(address),
      contentType: listing ? 'application/json' : 'application/octet-stream',
      body: Buffer.from(listing ? JSON.stringify(RELEASE) : `build of ${address}`),
    };
  };
  return github;
}

const filePath = (file: string) => fillPath(PASS_API_PATHS.extensionBuild, { file });

function setUp() {
  const github = createGitHub();
  const test = createPassTest({ fetchPublic: github.fetch });
  const ada = test.signIn(ADA);
  const get = (path: string) => test.send(ada, 'GET', path);
  return { github, test, get };
}

describe('the extension’s builds', () => {
  it('lists those of the latest release, and sends each as a file', async () => {
    const { get } = setUp();
    expect(ExtensionBuildsSchema.parse(await json(get(PASS_API_PATHS.extensionBuilds)))).toEqual({
      version: '1.0.0',
      builds: [
        { browser: 'chrome', file: CHROME },
        { browser: 'firefox', file: FIREFOX },
      ],
    });
    const chrome = await get(filePath(CHROME));
    expect(chrome.status).toBe(200);
    expect(chrome.headers.get('content-type')).toBe('application/zip');
    expect(chrome.headers.get('content-disposition')).toBe(`attachment; filename="${CHROME}"`);
    expect(await chrome.text()).toBe(`build of ${DOWNLOADS}/${CHROME}`);
    const firefox = await get(filePath(FIREFOX));
    expect(firefox.headers.get('content-type')).toBe('application/x-xpinstall');
  });

  it('takes no name but those listed, and only from someone signed in', async () => {
    const { github, test, get } = setUp();
    for (const name of ['ismou-pass-9.9.9-chrome.zip', 'ismou-pass-1.0.1.tar.gz', 'other.zip']) {
      expect((await get(filePath(name))).status).toBe(404);
    }
    expect((await test.send({}, 'GET', PASS_API_PATHS.extensionBuilds)).status).toBe(401);
    expect(github.asked).toEqual([expect.stringContaining('/releases/latest')]);
  });

  it('asks GitHub once an hour', async () => {
    const { github, test, get } = setUp();
    await Promise.all([get(filePath(CHROME)), get(filePath(CHROME))]);
    await get(PASS_API_PATHS.extensionBuilds);
    expect(github.asked).toHaveLength(2);
    test.clock.now = new Date(test.clock.now.getTime() + 60 * 60 * 1000 + 1);
    await get(filePath(CHROME));
    expect(github.asked).toHaveLength(4);
  });

  it('answers 502 when GitHub doesn’t, and asks again the next time', async () => {
    const { github, get } = setUp();
    github.down = true;
    const failed = await get(PASS_API_PATHS.extensionBuilds);
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain('too long');
    github.down = false;
    expect((await get(PASS_API_PATHS.extensionBuilds)).status).toBe(200);
  });
});
