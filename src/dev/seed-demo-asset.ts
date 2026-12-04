import {
  expandRun,
  isRunComplete,
  occurrencePath,
  type RunNode,
} from '@/src/domain/run';
import type { Process, ProcessId, Step, UserId } from '@/src/domain/types';
import type { ProcessRepository } from '@/src/ports/process-repository';
import type { RunRepository } from '@/src/ports/run-repository';

import packCameraBagSeed from '@/src/dev/demo-asset/pack-camera-bag.seed.json';

export type DemoAssetStepSpec = {
  key: string;
  body: string;
  kind?: 'action' | 'heading' | 'note';
  optional?: boolean;
  notes?: string;
  url?: string;
  /** Key of another process in the same seed. */
  include?: string;
};

export type DemoAssetProcessSpec = {
  key: string;
  title: string;
  notes?: string;
  pin?: boolean;
  steps: DemoAssetStepSpec[];
};

export type DemoAssetStoryboardBeat = {
  beat: number;
  durationSec: number;
  screen: string;
  action: string;
  focus: string;
  onScreen: string;
  narration: string;
};

export type DemoAssetSeed = {
  id: string;
  version: number;
  externalRef: string;
  title: string;
  pitch: string;
  disclaimer: string;
  persona: { displayName: string; email: string };
  processes: DemoAssetProcessSpec[];
  storyboard: DemoAssetStoryboardBeat[];
  runScript: {
    processKey: string;
    checkStepKeysInOrder: string[];
    skipOptionalKeys: string[];
  };
  marketingCopy: {
    shortCaption: string;
    communityPostHook: string;
    landingCallout: string;
  };
};

export type SeedDemoAssetResult = {
  seedId: string;
  processIdsByKey: Record<string, ProcessId>;
  stepIdsByKey: Record<string, string>;
  parentProcessId: ProcessId;
  nestedIncludeCount: number;
};

export type ReplayDemoAssetResult = SeedDemoAssetResult & {
  runId: string;
  checkedPaths: string[];
  complete: boolean;
};

/** Loads the GROWTH-003 pack-camera-bag seed JSON (fictional demo only). */
export function loadDemoAssetSeed(
  seed: DemoAssetSeed = packCameraBagSeed as DemoAssetSeed,
): DemoAssetSeed {
  if (!seed?.id || !Array.isArray(seed.processes) || seed.processes.length < 2) {
    throw new Error('Demo asset seed is missing processes.');
  }
  return seed;
}

function collectActionKeys(nodes: readonly RunNode[], keysByStepId: Map<string, string>): string[] {
  const keys: string[] = [];
  for (const node of nodes) {
    if (node.step.kind === 'action' && !node.step.optional) {
      const key = keysByStepId.get(node.step.id);
      if (key) keys.push(key);
    }
    if (node.include?.nodes.length) {
      keys.push(...collectActionKeys(node.include.nodes, keysByStepId));
    }
  }
  return keys;
}

function findNodeByStepKey(
  nodes: readonly RunNode[],
  stepKey: string,
  keysByStepId: Map<string, string>,
): RunNode | null {
  for (const node of nodes) {
    if (keysByStepId.get(node.step.id) === stepKey) return node;
    if (node.include?.nodes.length) {
      const nested = findNodeByStepKey(node.include.nodes, stepKey, keysByStepId);
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Seeds the GROWTH-003 camera-bag nesting demo through the process port.
 * Safe for tests and local marketing capture — never production user data.
 */
export async function seedDemoAsset(
  processes: ProcessRepository,
  ownerId: UserId,
  seed: DemoAssetSeed = loadDemoAssetSeed(),
): Promise<SeedDemoAssetResult> {
  const processIdsByKey: Record<string, ProcessId> = {};
  const stepIdsByKey: Record<string, string> = {};

  for (const spec of seed.processes) {
    const created = await processes.createProcess({
      ownerId,
      title: spec.title,
      notes: spec.notes,
    });
    processIdsByKey[spec.key] = created.id;
  }

  let nestedIncludeCount = 0;

  for (const spec of seed.processes) {
    const processId = processIdsByKey[spec.key];
    if (!processId) continue;

    for (const step of spec.steps) {
      const childProcessId = step.include ? processIdsByKey[step.include] ?? null : null;
      if (childProcessId) nestedIncludeCount += 1;
      const created = await processes.createStep({
        processId,
        body: step.body,
        kind: step.kind ?? 'action',
        optional: step.optional,
        notes: step.notes,
        url: step.url ?? null,
        childProcessId,
      });
      stepIdsByKey[step.key] = created.id;
    }

    if (spec.pin) {
      await processes.pinProcess(processId);
    }
  }

  const parentKey = seed.runScript.processKey;
  const parentProcessId = processIdsByKey[parentKey];
  if (!parentProcessId) {
    throw new Error(`Demo asset runScript processKey "${parentKey}" is missing.`);
  }
  if (nestedIncludeCount < 1) {
    throw new Error('Demo asset must include at least one nested process.');
  }

  return {
    seedId: seed.id,
    processIdsByKey,
    stepIdsByKey,
    parentProcessId,
    nestedIncludeCount,
  };
}

/**
 * Seeds the demo, opens a run, checks the scripted steps (including nested
 * body-check actions), and asserts the run reaches completion.
 */
export async function replayDemoAsset(
  processes: ProcessRepository,
  runs: RunRepository,
  ownerId: UserId,
  seed: DemoAssetSeed = loadDemoAssetSeed(),
): Promise<ReplayDemoAssetResult> {
  const seeded = await seedDemoAsset(processes, ownerId, seed);
  const keysByStepId = new Map(
    Object.entries(seeded.stepIdsByKey).map(([key, id]) => [id, key]),
  );

  const processMap = new Map<ProcessId, Process>();
  const stepsByProcess = new Map<ProcessId, Step[]>();

  for (const processId of Object.values(seeded.processIdsByKey)) {
    const process = await processes.getProcess(processId);
    if (!process) continue;
    processMap.set(processId, process);
    stepsByProcess.set(processId, await processes.listSteps(processId));
  }

  const nodes = expandRun({
    processId: seeded.parentProcessId,
    processes: processMap,
    stepsByProcess,
  });

  const expandedKeys = collectActionKeys(nodes, keysByStepId);
  for (const requiredKey of seed.runScript.checkStepKeysInOrder) {
    if (!expandedKeys.includes(requiredKey)) {
      throw new Error(`Run expansion is missing required step key "${requiredKey}".`);
    }
  }

  const run = await runs.openRun(seeded.parentProcessId);
  const checkedPaths: string[] = [];

  for (const stepKey of seed.runScript.checkStepKeysInOrder) {
    const node = findNodeByStepKey(nodes, stepKey, keysByStepId);
    if (!node) {
      throw new Error(`Could not resolve run node for step key "${stepKey}".`);
    }
    if (node.step.kind !== 'action') {
      throw new Error(`Step key "${stepKey}" is not an action.`);
    }
    await runs.check(run.id, node.step.id, node.path);
    checkedPaths.push(node.path);
  }

  const checks = await runs.listChecks(run.id);
  const checked = new Set(checks.map((check) => check.occurrencePath));
  const complete = isRunComplete(nodes, checked);

  if (!complete) {
    throw new Error('Demo asset run did not complete after scripted checks.');
  }

  // Nested include paths use occurrencePath([parentStepId, childStepId]).
  const nestedPath = checkedPaths.find((path) => path.split('/').filter(Boolean).length >= 2);
  if (!nestedPath) {
    throw new Error('Demo asset run did not check any nested include path.');
  }

  // Sanity: occurrencePath shape for the nested battery step.
  const includeStepId = seeded.stepIdsByKey['include-body'];
  const batteryStepId = seeded.stepIdsByKey.battery;
  if (includeStepId && batteryStepId) {
    const expected = occurrencePath([includeStepId, batteryStepId]);
    if (!checkedPaths.includes(expected)) {
      throw new Error('Nested Camera body check path was not checked.');
    }
  }

  return {
    ...seeded,
    runId: run.id,
    checkedPaths,
    complete,
  };
}

/** Total storyboard duration in seconds (for recording estimates). */
export function demoAssetDurationSec(seed: DemoAssetSeed = loadDemoAssetSeed()): number {
  return seed.storyboard.reduce((sum, beat) => sum + beat.durationSec, 0);
}
