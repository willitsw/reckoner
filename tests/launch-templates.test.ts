import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import {
  LAUNCH_TEMPLATE_KEYS,
  seedLaunchTemplates,
} from '../src/dev/launch-templates';
import { seedDemoLibrary } from '../src/dev/demo-library';

describe('seedLaunchTemplates (importable starter content)', () => {
  it('imports photography, cycling, and 3D printing workflows into an empty library', async () => {
    const processes = createMemoryProcessRepository();
    const ownerId = 'user_launch';

    const first = await seedLaunchTemplates(processes, ownerId);
    assert.equal(first.seeded, true);
    assert.equal(first.count, LAUNCH_TEMPLATE_KEYS.length);

    const list = await processes.listProcesses(ownerId);
    assert.equal(list.length, first.count);

    const titles = list.map((process) => process.title);
    assert.ok(titles.includes('Camera bag pack-out'));
    assert.ok(titles.includes('Camera body check'));
    assert.ok(titles.includes('Bike tune-up'));
    assert.ok(titles.includes('3D printer maintenance'));

    const second = await seedLaunchTemplates(processes, ownerId);
    assert.equal(second.seeded, false);
    assert.equal(second.count, first.count);
  });

  it('nests Camera body check inside Camera bag pack-out', async () => {
    const processes = createMemoryProcessRepository();
    const ownerId = 'user_nest';

    await seedLaunchTemplates(processes, ownerId);
    const list = await processes.listProcesses(ownerId);
    const packOut = list.find((process) => process.title === 'Camera bag pack-out');
    const bodyCheck = list.find((process) => process.title === 'Camera body check');
    assert.ok(packOut);
    assert.ok(bodyCheck);

    const steps = await processes.listSteps(packOut.id);
    const include = steps.find((step) => step.childProcessId === bodyCheck.id);
    assert.ok(include, 'pack-out should include the live body-check process');
    assert.equal(include.body, 'Camera body check');
  });

  it('pins the primary launch workflows for quick re-runs', async () => {
    const processes = createMemoryProcessRepository();
    await seedLaunchTemplates(processes, 'user_pins');

    const list = await processes.listProcesses('user_pins');
    const pinnedTitles = list
      .filter((process) => process.pinnedAt)
      .map((process) => process.title)
      .sort();

    assert.deepEqual(pinnedTitles, [
      '3D printer maintenance',
      'Bike tune-up',
      'Camera bag pack-out',
    ]);
  });

  it('keeps launch templates editable Process rows (not marketplace stubs)', async () => {
    const processes = createMemoryProcessRepository();
    await seedLaunchTemplates(processes, 'user_edit');

    const list = await processes.listProcesses('user_edit');
    const bike = list.find((process) => process.title === 'Bike tune-up');
    assert.ok(bike);
    assert.match(bike.notes ?? '', /long ride/i);

    const updated = await processes.updateProcess(bike.id, {
      title: 'My pre-ride tune-up',
      notes: 'Customized after first ride',
    });
    assert.equal(updated.title, 'My pre-ride tune-up');
    assert.equal(updated.notes, 'Customized after first ride');
  });
});

describe('seedDemoLibrary includes launch templates', () => {
  it('seeds the launch niches plus extra hobby samples for DEV', async () => {
    const processes = createMemoryProcessRepository();
    const result = await seedDemoLibrary(processes, 'user_demo');
    assert.equal(result.seeded, true);
    assert.ok(result.count > LAUNCH_TEMPLATE_KEYS.length);

    const titles = (await processes.listProcesses('user_demo')).map((p) => p.title);
    assert.ok(titles.includes('Camera bag pack-out'));
    assert.ok(titles.includes('Bike tune-up'));
    assert.ok(titles.includes('3D printer maintenance'));
    assert.ok(titles.some((title) => /sourdough|garden|guitar|weekend/i.test(title)));
  });
});
