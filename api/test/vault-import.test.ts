import { randomUUID } from 'node:crypto';
import { PASS_API_PATHS } from '@ismou-workspace/pass-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, blob, createPassTest } from './support/pass-test-app';

/** An encrypted blob of `length` characters: a long note, as a large export has. */
const longBlob = (length: number) => `v1.${'a'.repeat(16)}.${'b'.repeat(length - 21)}`;

describe('an import of a large export', () => {
  it('takes a large export of items with long notes at once', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    const vaultId = await test.setUp(ada);
    const items = Array.from({ length: 100 }, () => ({
      id: randomUUID(),
      vaultId,
      content: longBlob(150_000),
    }));

    const answered = await test.send(ada, 'POST', PASS_API_PATHS.itemsImport, { items });

    expect(answered.status).toBe(201);
    expect(await answered.json()).toHaveLength(100);
  });

  it('refuses an import whose declared body is over its limit, before reading it', async () => {
    const test = createPassTest();
    const ada = test.signIn(ADA);
    await test.setUp(ada);
    const largest = 65 * 1024 * 1024;

    const answered = await test.send(
      { ...ada, 'content-length': String(largest + 1) },
      'POST',
      PASS_API_PATHS.itemsImport,
      { items: [{ id: randomUUID(), vaultId: randomUUID(), content: blob('x') }] },
    );

    expect(answered.status).toBe(413);
  });
});
