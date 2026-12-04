import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { occurrencePath } from '../src/domain/run';
import { createPowerSyncLibraryForTests } from './helpers/powersync-test-db';

/** Postgres `uuid` columns accept RFC 4122 texts. */
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('ids when Web Crypto is missing (Hermes)', () => {
  const open: Array<{ close: () => Promise<void> }> = [];
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

  after(async () => {
    if (originalCrypto) {
      Object.defineProperty(globalThis, 'crypto', originalCrypto);
    }
    await Promise.all(open.splice(0).map((lib) => lib.close()));
  });

  it('creates a process, step, and run with uuid ids', async () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    const lib = await createPowerSyncLibraryForTests();
    open.push(lib);

    const process = await lib.processes.createProcess({
      ownerId: 'user_1',
      title: 'Glaze',
    });
    const step = await lib.processes.createStep({
      processId: process.id,
      body: 'Mix',
    });
    const run = await lib.runs.openRun(process.id);
    const check = await lib.runs.check(run.id, step.id, occurrencePath([step.id]));

    for (const id of [process.id, step.id, run.id, check.id]) {
      assert.match(id, UUID);
    }
    assert.equal(new Set([process.id, step.id, run.id, check.id]).size, 4);

    const loaded = await lib.processes.getProcess(process.id);
    assert.equal(loaded?.title, 'Glaze');
    assert.equal((await lib.runs.getInProgressRun(process.id))?.id, run.id);
  });

  it('prefers the Expo native uuid when Web Crypto is missing', async () => {
    const expected = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const previousExpo = Object.getOwnPropertyDescriptor(globalThis, 'expo');
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'expo', {
      value: { uuidv4: () => expected },
      configurable: true,
      writable: true,
    });

    try {
      const lib = await createPowerSyncLibraryForTests();
      open.push(lib);
      const process = await lib.processes.createProcess({
        ownerId: 'user_1',
        title: 'Glaze',
      });
      assert.equal(process.id, expected);
    } finally {
      if (previousExpo) {
        Object.defineProperty(globalThis, 'expo', previousExpo);
      } else {
        delete (globalThis as { expo?: unknown }).expo;
      }
    }
  });
});
