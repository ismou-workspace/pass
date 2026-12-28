import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import {
  createTestAppSession,
  createTestCore,
  createTestNativeSession,
} from '@ismou-workspace/app-server/testing';
import type { Account } from '@ismou-workspace/contracts';
import { PASS_API_PATHS, type VaultKeyInput } from '@ismou-workspace/pass-contracts';
import { IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { openPassDatabase } from '../../src/database/pass-database';
import type { FetchPublic } from '../../src/modules/site-icons/site-icon.service';
import { createPassApp, passPlatformConfig } from '../../src/pass.app';
import { loadPassConfig } from '../../src/pass.config';

export const PUBLIC_URL = 'http://localhost:4900';
export const CORE_URL = 'http://localhost:4000';

/** Account ids (the core's UUIDs) of the test accounts. */
export const ADA = '0a7d3c52-6f1e-4b8a-9c2d-1e4f5a6b7c8d';
export const GRACE = '5b9e1f37-2c4d-4e6f-8a1b-3c5d7e9f0a2b';

/** Something encrypted, as a client sends it (the server never reads it). */
export function blob(seed = 'x'): string {
  return `v1.${'a'.repeat(16)}.${seed.padEnd(24, 'b').replace(/[^A-Za-z0-9_-]/g, 'c')}`;
}

export const VAULT_KEY: VaultKeyInput = {
  kdf: { algorithm: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 4 },
  salt: 's'.repeat(22),
  byPassword: blob('password'),
  byRecovery: blob('recovery'),
};

/** Pass, a test core, a clock tests move. */
export function createPassTest({
  fetchPublic,
  webRoot = 'missing-web-build',
}: {
  fetchPublic?: FetchPublic;
  webRoot?: string;
} = {}) {
  const { database } = openPassDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  const config = loadPassConfig({ PUBLIC_URL, CORE_URL, WEB_ROOT: webRoot });
  const core = createTestCore({ coreUrl: CORE_URL, appId: 'pass' });
  const clock = { now: new Date('2026-12-09T10:00:00.000Z') };
  const pass = createPassApp({
    database,
    config,
    fetch: core.fetch,
    now: () => clock.now,
    fetchPublic,
  });

  const account = (accountId: string): Account => ({
    id: accountId,
    email: `${accountId}@example.com`,
    name: accountId,
    avatar: { kind: 'generated', seed: randomUUID() },
  });

  /** A browser signed in: the headers its same-origin requests carry. */
  function signIn(accountId: string): Record<string, string> {
    const cookie = createTestAppSession({
      database,
      config: passPlatformConfig(config),
      account: account(accountId),
      permissions: ['account:read'],
    });
    return { cookie, origin: PUBLIC_URL };
  }

  /** The browser extension's native session: its Bearer token, no cookie, no origin. */
  function extension(accountId: string): Record<string, string> {
    return {
      authorization: createTestNativeSession({
        database,
        config: passPlatformConfig(config),
        account: account(accountId),
        permissions: ['account:read'],
      }),
    };
  }

  function send(headers: Record<string, string>, method: string, path: string, body?: unknown) {
    return pass.app.request(path, {
      method,
      headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  /** Sets the account's vault up, with one vault; answers that vault's id. */
  async function setUp(headers: Record<string, string>): Promise<string> {
    const key = await send(headers, 'POST', PASS_API_PATHS.vaultKey, VAULT_KEY);
    if (key.status !== 201) throw new Error(`Setting up failed: ${key.status}`);
    const vaultId = randomUUID();
    const vault = await send(headers, 'POST', PASS_API_PATHS.vaults, {
      id: vaultId,
      content: blob('vault'),
    });
    if (vault.status !== 201) throw new Error(`Creating a vault failed: ${vault.status}`);
    return vaultId;
  }

  /** The topics reported changed since the last call, as `account:topic`, sorted. */
  async function topics(): Promise<string[]> {
    const changes = await core.changes();
    core.state.changeReports.length = 0;
    return [
      ...new Set(
        changes.flatMap((change) =>
          change.kind === 'topic' ? [`${change.accountId}:${change.topic}`] : [],
        ),
      ),
    ].sort();
  }

  return { pass, database, core, clock, signIn, extension, send, setUp, topics };
}

export async function json<T>(response: Response | Promise<Response>): Promise<T> {
  return (await (await response).json()) as T;
}
