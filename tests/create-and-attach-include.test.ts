import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createAlwaysFreeEntitlement } from '../src/adapters/memory/entitlement';
import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createAndAttachInclude } from '../src/modules/process/create-and-attach-include';

describe('createAndAttachInclude', () => {
  it('creates a blank process and attaches it to the step', async () => {
    const entitlements = createAlwaysFreeEntitlement();
    const processes = createMemoryProcessRepository();
    const parent = await processes.createProcess({ ownerId: 'user_1', title: 'Day hike' });
    const step = await processes.createStep({ processId: parent.id, body: 'Pack gear' });

    const created = await createAndAttachInclude(entitlements, processes, {
      ownerId: 'user_1',
      stepId: step.id,
    });

    assert.equal(created.ownerId, 'user_1');
    assert.equal(created.title, '');
    const [attached] = await processes.listSteps(parent.id);
    assert.equal(attached?.id, step.id);
    assert.equal(attached?.childProcessId, created.id);
  });

  it('soft-deletes the created process when attach throws', async () => {
    const entitlements = createAlwaysFreeEntitlement();
    const processes = createMemoryProcessRepository();
    const parent = await processes.createProcess({ ownerId: 'user_1', title: 'Day hike' });

    await assert.rejects(
      () =>
        createAndAttachInclude(entitlements, processes, {
          ownerId: 'user_1',
          stepId: 'missing-step',
        }),
      /Step not found/,
    );

    const listed = await processes.listProcesses('user_1');
    assert.deepEqual(
      listed.map((process) => process.id),
      [parent.id],
    );
  });
});
