import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAnalyticsAdapter } from '../src/adapters/memory/analytics';
import { createAlwaysFreeEntitlement } from '../src/adapters/memory/entitlement';
import { createMemoryLibrary } from '../src/adapters/memory/process-repository';
import { expandRun, occurrencePath } from '../src/domain/run';
import {
  attachIncludeWithAnalytics,
  checkRunStepWithAnalytics,
  createMemoryActivationLedger,
  createProcessWithAnalytics,
  createStepWithAnalytics,
  openRunWithAnalytics,
  trackAppSignedIn,
} from '../src/modules/analytics/activation';

describe('activation analytics (METRICS-003)', () => {
  it('tracks app_signed_in once per successful sign-in action (not on repeat call with same session restore semantics)', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const ledger = createMemoryActivationLedger();

    await trackAppSignedIn(analytics, ledger, {
      userId: 'user_1',
      authProvider: 'email',
    });
    await trackAppSignedIn(analytics, ledger, {
      userId: 'user_1',
      authProvider: 'email',
    });

    const signedIn = analytics.events.filter((event) => event.name === 'app_signed_in');
    assert.equal(signedIn.length, 2);
    assert.equal(signedIn[0]?.properties.is_first_sign_in, true);
    assert.equal(signedIn[1]?.properties.is_first_sign_in, false);
    assert.equal(signedIn[0]?.properties.auth_provider, 'email');
    assert.equal(signedIn[0]?.properties.user_id, 'user_1');
    assert.equal(signedIn[0]?.properties.surface, 'app');
    assert.equal(signedIn[0]?.properties.event_version, 1);
    assert.ok(typeof signedIn[0]?.properties.occurred_at === 'string');
    assert.equal(
      Object.prototype.hasOwnProperty.call(signedIn[0]?.properties ?? {}, 'title'),
      false,
    );
  });

  it('tracks process_created with is_first_process and without title content', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const entitlements = createAlwaysFreeEntitlement();
    const { processes } = createMemoryLibrary();

    const first = await createProcessWithAnalytics(analytics, entitlements, processes, {
      ownerId: 'user_1',
      title: 'Secret pack-out title',
      source: 'blank',
    });
    const second = await createProcessWithAnalytics(analytics, entitlements, processes, {
      ownerId: 'user_1',
      title: 'Another title',
      source: 'blank',
    });

    const created = analytics.events.filter((event) => event.name === 'process_created');
    assert.equal(created.length, 2);
    assert.equal(created[0]?.properties.is_first_process, true);
    assert.equal(created[0]?.properties.process_id, first.id);
    assert.equal(created[0]?.properties.source, 'blank');
    assert.equal(created[1]?.properties.is_first_process, false);
    assert.equal(created[1]?.properties.process_id, second.id);
    assert.equal(created[0]?.properties.title, undefined);
    assert.ok(!JSON.stringify(created[0]?.properties).includes('Secret'));
  });

  it('tracks process_step_created once per createStep and flags first step', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const { processes } = createMemoryLibrary();
    const process = await processes.createProcess({ ownerId: 'user_1', title: 'Kit' });

    const step1 = await createStepWithAnalytics(analytics, processes, {
      processId: process.id,
      body: 'Do not leak this body',
      kind: 'action',
    });
    // Re-invoking track helpers is action-based; calling create twice fires twice — not on "re-render".
    const step2 = await createStepWithAnalytics(analytics, processes, {
      processId: process.id,
      body: 'Second',
      kind: 'note',
    });

    const steps = analytics.events.filter((event) => event.name === 'process_step_created');
    assert.equal(steps.length, 2);
    assert.equal(steps[0]?.properties.is_first_step_for_process, true);
    assert.equal(steps[0]?.properties.step_id, step1.id);
    assert.equal(steps[0]?.properties.step_kind, 'check');
    assert.equal(steps[1]?.properties.is_first_step_for_process, false);
    assert.equal(steps[1]?.properties.step_id, step2.id);
    assert.equal(steps[1]?.properties.step_kind, 'note_slot');
    assert.ok(!JSON.stringify(steps[0]?.properties).includes('leak'));
  });

  it('tracks process_included when an include edge is attached, once per attach', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const { processes } = createMemoryLibrary();
    const parent = await processes.createProcess({ ownerId: 'user_1', title: 'Parent' });
    const child = await processes.createProcess({ ownerId: 'user_1', title: 'Child' });
    const step = await processes.createStep({ processId: parent.id, body: 'Include slot' });

    await attachIncludeWithAnalytics(analytics, processes, {
      ownerId: 'user_1',
      stepId: step.id,
      childProcessId: child.id,
    });
    // Idempotent re-attach of the same child must not double-fire.
    await attachIncludeWithAnalytics(analytics, processes, {
      ownerId: 'user_1',
      stepId: step.id,
      childProcessId: child.id,
    });

    const included = analytics.events.filter((event) => event.name === 'process_included');
    assert.equal(included.length, 1);
    assert.equal(included[0]?.properties.parent_process_id, parent.id);
    assert.equal(included[0]?.properties.child_process_id, child.id);
    assert.equal(included[0]?.properties.is_first_include_for_user, true);
  });

  it('tracks run_opened only when a new in-progress run is created (no double-fire on resume)', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const ledger = createMemoryActivationLedger();
    const { processes, runs } = createMemoryLibrary();
    const process = await processes.createProcess({ ownerId: 'user_1', title: 'Run me' });
    await processes.createStep({ processId: process.id, body: 'Step' });

    const first = await openRunWithAnalytics(analytics, ledger, runs, {
      processId: process.id,
      ownerId: 'user_1',
    });
    const again = await openRunWithAnalytics(analytics, ledger, runs, {
      processId: process.id,
      ownerId: 'user_1',
    });

    assert.equal(again.id, first.id);
    const opened = analytics.events.filter((event) => event.name === 'run_opened');
    assert.equal(opened.length, 1);
    assert.equal(opened[0]?.properties.run_id, first.id);
    assert.equal(opened[0]?.properties.process_id, process.id);
    assert.equal(opened[0]?.properties.is_first_run_for_user, true);
    assert.equal(opened[0]?.properties.is_first_run_for_process, true);
  });

  it('tracks run_completed once when a check transitions the run to complete', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const ledger = createMemoryActivationLedger();
    const { processes, runs } = createMemoryLibrary();
    const process = await processes.createProcess({ ownerId: 'user_1', title: 'Finish me' });
    const child = await processes.createProcess({ ownerId: 'user_1', title: 'Nested' });
    const action = await processes.createStep({ processId: process.id, body: 'Top' });
    const includeStep = await processes.createStep({
      processId: process.id,
      body: 'Nest',
    });
    await processes.updateStep(includeStep.id, { childProcessId: child.id });
    await processes.createStep({ processId: child.id, body: 'Child action' });

    const run = await runs.openRun(process.id);
    const stepsByProcess = new Map([
      [process.id, await processes.listSteps(process.id)],
      [child.id, await processes.listSteps(child.id)],
    ]);
    const processesMap = new Map([
      [process.id, process],
      [child.id, (await processes.getProcess(child.id))!],
    ]);
    const nodes = expandRun({
      processId: process.id,
      processes: processesMap,
      stepsByProcess,
    });

    const pathTop = occurrencePath([action.id]);
    const childAction = (await processes.listSteps(child.id))[0]!;
    const pathChild = occurrencePath([includeStep.id, childAction.id]);

    await checkRunStepWithAnalytics(analytics, ledger, runs, {
      userId: 'user_1',
      runId: run.id,
      processId: process.id,
      stepId: action.id,
      occurrencePath: pathTop,
      nodes,
      previouslyChecked: new Set(),
    });

    let completed = analytics.events.filter((event) => event.name === 'run_completed');
    assert.equal(completed.length, 0);

    const afterFirst = new Set([pathTop]);
    await checkRunStepWithAnalytics(analytics, ledger, runs, {
      userId: 'user_1',
      runId: run.id,
      processId: process.id,
      stepId: childAction.id,
      occurrencePath: pathChild,
      nodes,
      previouslyChecked: afterFirst,
    });

    completed = analytics.events.filter((event) => event.name === 'run_completed');
    assert.equal(completed.length, 1);
    assert.equal(completed[0]?.properties.run_id, run.id);
    assert.equal(completed[0]?.properties.is_first_completion_for_user, true);
    assert.equal(completed[0]?.properties.checked_step_count, 2);
    assert.equal(completed[0]?.properties.included_process_count, 1);

    // Re-render / duplicate completion evaluation must not double-fire.
    await checkRunStepWithAnalytics(analytics, ledger, runs, {
      userId: 'user_1',
      runId: run.id,
      processId: process.id,
      stepId: childAction.id,
      occurrencePath: pathChild,
      nodes,
      previouslyChecked: new Set([pathTop, pathChild]),
      alreadyComplete: true,
    });
    completed = analytics.events.filter((event) => event.name === 'run_completed');
    assert.equal(completed.length, 1);
  });
});
