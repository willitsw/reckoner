import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryLibrary } from '../src/adapters/memory/process-repository';
import {
  demoAssetDurationSec,
  loadDemoAssetSeed,
  replayDemoAsset,
  seedDemoAsset,
} from '../src/dev/seed-demo-asset';

describe('GROWTH-003 demo asset (pack camera bag)', () => {
  it('loads fictional seed JSON with nesting and marketing copy', () => {
    const seed = loadDemoAssetSeed();
    assert.equal(seed.externalRef, 'GROWTH-003');
    assert.match(seed.disclaimer, /no real user data/i);
    assert.equal(seed.persona.email, 'demo@reckoner.example');
    assert.ok(seed.processes.some((process) => process.key === 'camera-body'));
    assert.ok(seed.processes.some((process) => process.key === 'pack-camera'));
    const pack = seed.processes.find((process) => process.key === 'pack-camera');
    assert.ok(pack?.steps.some((step) => step.include === 'camera-body'));
    assert.ok(seed.storyboard.length >= 5);
    assert.ok(demoAssetDurationSec(seed) > 20);
    assert.match(seed.marketingCopy.landingCallout, /nest/i);
  });

  it('seeds Pack camera bag including Camera body check', async () => {
    const { processes } = createMemoryLibrary();
    const result = await seedDemoAsset(processes, 'user_demo_asset');

    assert.equal(result.nestedIncludeCount, 1);
    const list = await processes.listProcesses('user_demo_asset');
    assert.equal(list.length, 2);
    assert.ok(list.some((process) => process.title === 'Pack camera bag'));
    assert.ok(list.some((process) => process.title === 'Camera body check'));

    const packSteps = await processes.listSteps(result.parentProcessId);
    const include = packSteps.find((step) => step.childProcessId);
    assert.ok(include);
    assert.equal(include.childProcessId, result.processIdsByKey['camera-body']);
  });

  it('replays run through nested checks to completion', async () => {
    const { processes, runs } = createMemoryLibrary();
    const replayed = await replayDemoAsset(processes, runs, 'user_demo_replay');

    assert.equal(replayed.complete, true);
    assert.ok(replayed.checkedPaths.some((path) => path.split('/').filter(Boolean).length >= 2));
    assert.ok(replayed.runId);
  });
});
