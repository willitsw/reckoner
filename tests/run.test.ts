import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryLibrary } from '../src/adapters/memory/process-repository';
import { INCLUDE_DEPTH_LIMIT } from '../src/domain/include';
import {
  expandRun,
  isRunComplete,
  isSatisfied,
  occurrencePath,
  requiredProgress,
  stepIdFromPath,
} from '../src/domain/run';
import type { Process, ProcessId, Step } from '../src/domain/types';
import { registerRunRepositoryContract } from './contracts/run-contract';

const owner = 'user_1';

function process(id: string, title: string, deletedAt: string | null = null): Process {
  return {
    id,
    ownerId: owner,
    createdBy: owner,
    updatedBy: owner,
    title,
    notes: '',
    pinnedAt: null,
    archivedAt: null,
    deletedAt,
    createdAt: '2026-09-13T00:00:00.000Z',
    updatedAt: '2026-09-13T00:00:00.000Z',
  };
}

function step(partial: Partial<Step> & Pick<Step, 'id' | 'processId' | 'body'>): Step {
  return {
    ownerId: owner,
    createdBy: owner,
    updatedBy: owner,
    position: partial.id,
    kind: 'action',
    optional: false,
    notes: '',
    url: null,
    childProcessId: null,
    deletedAt: null,
    createdAt: '2026-09-13T00:00:00.000Z',
    updatedAt: '2026-09-13T00:00:00.000Z',
    ...partial,
  };
}

function expandFixture(rootId: ProcessId, processes: Process[], steps: Step[]) {
  return expandRun({
    processId: rootId,
    processes: new Map(processes.map((item) => [item.id, item])),
    stepsByProcess: new Map(
      [...new Set(steps.map((item) => item.processId))].map((processId) => [
        processId,
        steps.filter((item) => item.processId === processId),
      ]),
    ),
  });
}

registerRunRepositoryContract('memory', () => createMemoryLibrary());

describe('run expansion', () => {
  it('checks the same child twice on different paths, and rolls an include up when its required steps are done', () => {
    const pack = process('pack', 'Pack');
    const camera = process('camera', 'Camera');
    const steps = [
      step({ id: 's1', processId: 'pack', body: 'Kit', childProcessId: 'camera' }),
      step({ id: 's3', processId: 'pack', body: 'Spare kit', childProcessId: 'camera' }),
      step({ id: 's2', processId: 'camera', body: 'Insert battery' }),
      step({ id: 's4', processId: 'camera', body: 'Optional cloth', optional: true }),
      step({
        id: 'h1',
        processId: 'pack',
        body: 'Before you leave',
        kind: 'heading',
        position: 'h',
      }),
    ];
    const nodes = expandFixture('pack', [pack, camera], steps);

    const first = nodes.find((node) => node.step.id === 's1');
    const second = nodes.find((node) => node.step.id === 's3');
    assert.equal(first?.path, occurrencePath(['s1']));
    assert.equal(first?.include?.nodes[0]?.path, occurrencePath(['s1', 's2']));
    assert.equal(second?.include?.nodes[0]?.path, occurrencePath(['s3', 's2']));

    const battery = first?.include?.nodes[0]?.path ?? '';
    assert.equal(isSatisfied(first!, new Set([battery])), true);
    assert.equal(isSatisfied(second!, new Set([battery])), false);
    assert.equal(isSatisfied(first!, new Set([first!.path])), true);
  });

  it('does not treat a deleted include as done unless it is explicitly checked', () => {
    const parent = process('parent', 'Session');
    const child = process('child', 'Lights', '2026-09-13T00:00:00.000Z');
    const include = step({
      id: 's1',
      processId: 'parent',
      body: 'Set lights',
      childProcessId: 'child',
    });
    const nodes = expandFixture('parent', [parent, child], [include]);

    assert.equal(nodes[0]?.include?.unavailable, true);
    assert.equal(nodes[0]?.include?.truncated, false);
    assert.equal(isSatisfied(nodes[0]!, new Set()), false);
    assert.equal(isSatisfied(nodes[0]!, new Set([nodes[0]!.path])), true);
  });

  it('marks a runtime include cycle unavailable and does not roll it up unless checked', () => {
    const a = process('a', 'A');
    const b = process('b', 'B');
    const nodes = expandFixture(
      'a',
      [a, b],
      [
        step({ id: 'a1', processId: 'a', body: 'Do B', childProcessId: 'b' }),
        step({ id: 'b1', processId: 'b', body: 'Back to A', childProcessId: 'a' }),
      ],
    );

    const nested = nodes[0]?.include?.nodes[0];
    assert.equal(nested?.include?.unavailable, true);
    assert.equal(nested?.include?.truncated, false);
    assert.equal(nested?.include?.nodes.length, 0);
    assert.equal(isSatisfied(nested!, new Set()), false);
    assert.equal(isSatisfied(nested!, new Set([nested!.path])), true);
    assert.equal(isSatisfied(nodes[0]!, new Set()), false);
  });

  it('truncates includes at the depth stop without marking them unavailable', () => {
    const processes = Array.from({ length: INCLUDE_DEPTH_LIMIT + 1 }, (_, index) =>
      process(`p${index}`, `Level ${index}`),
    );
    const steps = processes.slice(0, -1).map((item, index) =>
      step({
        id: `s${index}`,
        processId: item.id,
        body: `Next ${index}`,
        childProcessId: processes[index + 1]!.id,
      }),
    );
    const nodes = expandFixture('p0', processes, steps);

    let cursor = nodes[0];
    for (let depth = 0; depth < INCLUDE_DEPTH_LIMIT - 1; depth += 1) {
      assert.equal(cursor?.include?.unavailable, false);
      assert.equal(cursor?.include?.truncated, false);
      cursor = cursor?.include?.nodes[0];
    }

    assert.ok(cursor);
    assert.equal(cursor.include?.unavailable, false);
    assert.equal(cursor.include?.truncated, true);
    assert.equal(cursor.include?.nodes.length, 0);
    assert.equal(isSatisfied(cursor, new Set()), false);
    assert.equal(isSatisfied(cursor, new Set([cursor.path])), true);
  });
});

describe('run progress and completion', () => {
  it('treats an unchecked optional action as complete and excludes it from required progress', async () => {
    const root = process('root', 'Pack');
    const required = step({ id: 'req', processId: 'root', body: 'Pack bag' });
    const optional = step({ id: 'opt', processId: 'root', body: 'Spare socks', optional: true });
    const nodes = expandFixture('root', [root], [required, optional]);

    assert.equal(isRunComplete(nodes, new Set()), false);
    assert.deepEqual(requiredProgress(nodes, new Set()), { done: 0, total: 1 });

    const requiredNode = nodes.find((node) => node.step.id === 'req');
    const optionalNode = nodes.find((node) => node.step.id === 'opt');
    assert.ok(requiredNode);
    assert.ok(optionalNode);
    const requiredPath = requiredNode.path;
    const optionalPath = optionalNode.path;
    const withRequired = new Set([requiredPath]);
    assert.equal(isRunComplete(nodes, withRequired), true);
    assert.deepEqual(requiredProgress(nodes, withRequired), { done: 1, total: 1 });
    assert.equal(isSatisfied(optionalNode, new Set()), true);

    const { processes, runs } = createMemoryLibrary();
    const processRow = await processes.createProcess({ ownerId: owner, title: 'Pack' });
    const requiredStep = await processes.createStep({ processId: processRow.id, body: 'Pack bag' });
    const optionalStep = await processes.createStep({
      processId: processRow.id,
      body: 'Spare socks',
      optional: true,
    });
    const run = await runs.openRun(processRow.id);
    await runs.check(run.id, requiredStep.id, occurrencePath([requiredStep.id]));
    await runs.check(run.id, optionalStep.id, occurrencePath([optionalStep.id]));
    const checks = await runs.listChecks(run.id);
    assert.equal(checks.length, 2);
    assert.equal(
      checks.some((check) => check.occurrencePath === occurrencePath([optionalStep.id])),
      true,
    );

    const withBoth = new Set([requiredPath, optionalPath]);
    assert.equal(isRunComplete(nodes, withBoth), true);
    assert.deepEqual(requiredProgress(nodes, withBoth), { done: 1, total: 1 });
  });

  it('counts only top-level required actions while completion walks nested includes', () => {
    const pack = process('pack', 'Pack');
    const camera = process('camera', 'Camera');
    const steps = [
      step({ id: 's1', processId: 'pack', body: 'Kit', childProcessId: 'camera' }),
      step({ id: 's3', processId: 'pack', body: 'Spare kit', childProcessId: 'camera' }),
      step({ id: 's2', processId: 'camera', body: 'Insert battery' }),
      step({ id: 's4', processId: 'camera', body: 'Optional cloth', optional: true }),
      step({
        id: 'h1',
        processId: 'pack',
        body: 'Before you leave',
        kind: 'heading',
        position: 'h',
      }),
    ];
    const nodes = expandFixture('pack', [pack, camera], steps);

    assert.deepEqual(requiredProgress(nodes, new Set()), { done: 0, total: 2 });
    assert.equal(isRunComplete(nodes, new Set()), false);

    const firstBattery = occurrencePath(['s1', 's2']);
    assert.deepEqual(requiredProgress(nodes, new Set([firstBattery])), { done: 1, total: 2 });
    assert.equal(isRunComplete(nodes, new Set([firstBattery])), false);

    const bothBatteries = new Set([firstBattery, occurrencePath(['s3', 's2'])]);
    assert.deepEqual(requiredProgress(nodes, bothBatteries), { done: 2, total: 2 });
    assert.equal(isRunComplete(nodes, bothBatteries), true);
  });
});

describe('stepIdFromPath', () => {
  it('returns the only segment for a single-segment path', () => {
    assert.equal(stepIdFromPath('/s1'), 's1');
    assert.equal(stepIdFromPath('s1'), 's1');
  });

  it('returns the last segment for a nested path', () => {
    assert.equal(stepIdFromPath('/s1/s2'), 's2');
    assert.equal(stepIdFromPath('/parent/child/leaf'), 'leaf');
  });

  it('returns null for empty or garbage input with no segments', () => {
    assert.equal(stepIdFromPath(''), null);
    assert.equal(stepIdFromPath('/'), null);
    assert.equal(stepIdFromPath('///'), null);
  });
});
