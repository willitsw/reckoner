import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { applyPulledProcess } from '../src/adapters/powersync/apply-pulled-process';
import { decideLww } from '../src/domain/lww';
import { rankBetween } from '../src/domain/rank';
import { createPowerSyncLibraryForTests } from './helpers/powersync-test-db';

const openLibs: Array<{ close: () => Promise<void> }> = [];

after(async () => {
  await Promise.all(openLibs.splice(0).map((lib) => lib.close()));
});

describe('last-write-wins by updated_at', () => {
  it('applies a fake pull when remote updated_at is newer', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const local = await lib.processes.createProcess({
      ownerId: 'user_1',
      title: 'Local draft',
      notes: 'mine',
    });

    const remoteUpdatedAt = new Date(Date.parse(local.updatedAt) + 60_000).toISOString();
    const decision = await applyPulledProcess(lib.db, {
      id: local.id,
      owner_id: local.ownerId,
      created_by: local.createdBy,
      updated_by: 'user_other_device',
      title: 'Pulled from elsewhere',
      notes: 'theirs',
      pinned_at: null,
      archived_at: null,
      created_at: local.createdAt,
      updated_at: remoteUpdatedAt,
      deleted_at: null,
    });

    assert.equal(decision, 'applied');
    const afterPull = await lib.processes.getProcess(local.id);
    assert.ok(afterPull);
    assert.equal(afterPull.title, 'Pulled from elsewhere');
    assert.equal(afterPull.notes, 'theirs');
    assert.equal(afterPull.updatedAt, remoteUpdatedAt);
    assert.equal(afterPull.updatedBy, 'user_other_device');
  });

  it('keeps local row when remote updated_at is older', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const local = await lib.processes.createProcess({
      ownerId: 'user_1',
      title: 'Local wins',
      notes: 'keep me',
    });

    const olderUpdatedAt = new Date(Date.parse(local.updatedAt) - 60_000).toISOString();
    const decision = await applyPulledProcess(lib.db, {
      id: local.id,
      owner_id: local.ownerId,
      created_by: local.createdBy,
      updated_by: 'user_stale',
      title: 'Stale remote',
      notes: 'should not apply',
      pinned_at: null,
      archived_at: null,
      created_at: local.createdAt,
      updated_at: olderUpdatedAt,
      deleted_at: null,
    });

    assert.equal(decision, 'kept_local');
    const afterPull = await lib.processes.getProcess(local.id);
    assert.ok(afterPull);
    assert.equal(afterPull.title, 'Local wins');
    assert.equal(afterPull.notes, 'keep me');
    assert.equal(afterPull.updatedAt, local.updatedAt);
  });

  it('inserts when the pulled row is new', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const remoteId = globalThis.crypto.randomUUID();
    const now = new Date().toISOString();
    const decision = await applyPulledProcess(lib.db, {
      id: remoteId,
      owner_id: 'user_1',
      created_by: 'user_1',
      updated_by: 'user_1',
      title: 'Brand new from sync',
      notes: '',
      pinned_at: null,
      archived_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    assert.equal(decision, 'applied');
    const loaded = await lib.processes.getProcess(remoteId);
    assert.ok(loaded);
    assert.equal(loaded.title, 'Brand new from sync');
  });
});

describe('decideLww (pure)', () => {
  it('chooses apply when remote is newer or local is missing', () => {
    assert.equal(
      decideLww({
        localUpdatedAt: '2026-01-01T00:00:00.000Z',
        remoteUpdatedAt: '2026-01-02T00:00:00.000Z',
      }),
      'apply',
    );
    assert.equal(
      decideLww({ localUpdatedAt: null, remoteUpdatedAt: '2026-01-02T00:00:00.000Z' }),
      'apply',
    );
  });

  it('chooses keep when remote is older or equal', () => {
    assert.equal(
      decideLww({
        localUpdatedAt: '2026-01-02T00:00:00.000Z',
        remoteUpdatedAt: '2026-01-01T00:00:00.000Z',
      }),
      'keep',
    );
    assert.equal(
      decideLww({
        localUpdatedAt: '2026-01-02T00:00:00.000Z',
        remoteUpdatedAt: '2026-01-02T00:00:00.000Z',
      }),
      'keep',
    );
  });
});

describe('step reorder vs process-row LWW', () => {
  it('applyPulledProcess leaves step order unchanged when only the process row is pulled', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const process = await lib.processes.createProcess({ ownerId: 'user_1', title: 'Pack' });
    const first = await lib.processes.createStep({ processId: process.id, body: 'A' });
    const second = await lib.processes.createStep({ processId: process.id, body: 'B' });
    const third = await lib.processes.createStep({ processId: process.id, body: 'C' });

    const moved = rankBetween(first.position, second.position, '');
    await lib.processes.updateStep(third.id, { position: moved });
    assert.deepEqual(
      (await lib.processes.listSteps(process.id)).map((step) => step.body),
      ['A', 'C', 'B'],
    );

    const processUpdatedAtBefore = (await lib.processes.getProcess(process.id))!.updatedAt;
    const remoteUpdatedAt = new Date(Date.parse(processUpdatedAtBefore) + 60_000).toISOString();
    await applyPulledProcess(lib.db, {
      id: process.id,
      owner_id: process.ownerId,
      created_by: process.createdBy,
      updated_by: 'user_other_device',
      title: 'Pack (renamed elsewhere)',
      notes: process.notes,
      pinned_at: process.pinnedAt,
      archived_at: process.archivedAt,
      created_at: process.createdAt,
      updated_at: remoteUpdatedAt,
      deleted_at: null,
    });

    assert.equal((await lib.processes.getProcess(process.id))!.title, 'Pack (renamed elsewhere)');
    assert.deepEqual(
      (await lib.processes.listSteps(process.id)).map((step) => step.body),
      ['A', 'C', 'B'],
      'process-row LWW must not reshuffle steps',
    );
  });

  it('simulates a remote step pull: newer updated_at overwrites local position (no applyPulledStep)', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const process = await lib.processes.createProcess({ ownerId: 'user_1', title: 'Pack' });
    const first = await lib.processes.createStep({ processId: process.id, body: 'A' });
    const second = await lib.processes.createStep({ processId: process.id, body: 'B' });
    const third = await lib.processes.createStep({ processId: process.id, body: 'C' });

    // Device A: move C between A and B.
    const localMoved = rankBetween(first.position, second.position, '');
    await lib.processes.updateStep(third.id, { position: localMoved });
    const localThird = (await lib.processes.listSteps(process.id)).find((s) => s.id === third.id)!;
    assert.equal(localThird.position, localMoved);

    // Device B (simulated pull): put C after B with a newer updated_at.
    // Live sync has no applyPulledStep — the SQLite row is replaced as delivered.
    // Use a distinct rank (not equal to B) so list order is not id-tiebreak flaky.
    const remotePosition = rankBetween(second.position, null, '');
    const remoteUpdatedAt = new Date(Date.parse(localThird.updatedAt) + 60_000).toISOString();
    await lib.db.execute(
      `UPDATE steps SET position = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
      [remotePosition, remoteUpdatedAt, 'user_other_device', third.id],
    );

    const after = await lib.processes.listSteps(process.id);
    assert.deepEqual(
      after.map((step) => step.body),
      ['A', 'B', 'C'],
      'last step-row write with newer updated_at wins; documents missing step-level LWW helper',
    );
    assert.equal(after.find((s) => s.id === third.id)!.updatedAt, remoteUpdatedAt);
  });
});
