import { createProcessWithEntitlement } from '@/src/modules/billing/create-process-with-entitlement';
import {
  createMemoryActivationLedger,
  type ActivationLedger,
} from '@/src/modules/analytics/activation-ledger';
import { accountEventProps } from '@/src/modules/analytics/common-props';
import { trackAnalyticsEvent } from '@/src/modules/analytics/track-event';
import { isRunComplete, type RunNode } from '@/src/domain/run';
import type { Process, ProcessId, Run, Step, StepKind, UserId } from '@/src/domain/types';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type { EntitlementPort } from '@/src/ports/entitlement';
import type {
  CreateProcessInput,
  CreateStepInput,
  ProcessRepository,
} from '@/src/ports/process-repository';
import type { RunRepository } from '@/src/ports/run-repository';

export { createMemoryActivationLedger, type ActivationLedger };

export type AuthProviderAnalytics = 'email' | 'apple' | 'google' | 'other' | 'unknown';

export type ProcessCreateSource = 'blank' | 'template_import' | 'duplicate' | 'unknown';

export type StepKindAnalytics =
  | 'check'
  | 'note_slot'
  | 'media_slot'
  | 'include'
  | 'other'
  | 'unknown';

function mapStepKind(kind: StepKind | undefined, childProcessId: string | null | undefined): StepKindAnalytics {
  if (childProcessId) return 'include';
  if (kind === 'action' || kind === undefined) return 'check';
  if (kind === 'note') return 'note_slot';
  if (kind === 'heading') return 'other';
  return 'unknown';
}

async function countOwnedProcesses(processes: ProcessRepository, ownerId: UserId): Promise<number> {
  const [live, archived] = await Promise.all([
    processes.listProcesses(ownerId),
    processes.listArchivedProcesses(ownerId),
  ]);
  return live.length + archived.length;
}

async function userHasInclude(processes: ProcessRepository, ownerId: UserId): Promise<boolean> {
  const [live, archived] = await Promise.all([
    processes.listProcesses(ownerId),
    processes.listArchivedProcesses(ownerId),
  ]);
  for (const process of [...live, ...archived]) {
    const steps = await processes.listSteps(process.id);
    if (steps.some((step) => step.childProcessId)) return true;
  }
  return false;
}

/**
 * Sign-in completion. Call only after a successful interactive sign-in
 * (password or provider), not on session restore / re-render.
 */
export async function trackAppSignedIn(
  analytics: AnalyticsPort,
  ledger: ActivationLedger,
  input: { userId: string; authProvider: AuthProviderAnalytics },
): Promise<void> {
  const isFirstSignIn = ledger.claimFirst(input.userId, 'sign_in');
  await trackAnalyticsEvent(analytics, 'app_signed_in', {
    ...accountEventProps(input.userId),
    auth_provider: input.authProvider,
    is_first_sign_in: isFirstSignIn,
  });
  await analytics.identify(input.userId, { auth_provider: input.authProvider });
}

/**
 * Create a process and emit `process_created` (taxonomy props only — no title).
 */
export async function createProcessWithAnalytics(
  analytics: AnalyticsPort,
  entitlements: EntitlementPort,
  processes: ProcessRepository,
  input: CreateProcessInput & { source?: ProcessCreateSource },
): Promise<Process> {
  const { source = 'blank', ...createInput } = input;
  const isFirstProcess = (await countOwnedProcesses(processes, createInput.ownerId)) === 0;
  const created = await createProcessWithEntitlement(entitlements, processes, createInput);
  await trackAnalyticsEvent(analytics, 'process_created', {
    ...accountEventProps(createInput.ownerId),
    process_id: created.id,
    is_first_process: isFirstProcess,
    source,
  });
  return created;
}

/**
 * Create a step and emit `process_step_created` without body/notes/url content.
 */
export async function createStepWithAnalytics(
  analytics: AnalyticsPort,
  processes: ProcessRepository,
  input: CreateStepInput,
): Promise<Step> {
  const process = await processes.getProcess(input.processId);
  if (!process) throw new Error(`Process not found: ${input.processId}`);
  const existing = await processes.listSteps(input.processId);
  const isFirstStepForProcess = existing.length === 0;
  const created = await processes.createStep(input);
  await trackAnalyticsEvent(analytics, 'process_step_created', {
    ...accountEventProps(process.ownerId),
    process_id: input.processId,
    step_id: created.id,
    is_first_step_for_process: isFirstStepForProcess,
    step_kind: mapStepKind(created.kind, created.childProcessId),
  });
  return created;
}

/**
 * Attach an include edge and emit `process_included` once when the child changes.
 */
export async function attachIncludeWithAnalytics(
  analytics: AnalyticsPort,
  processes: ProcessRepository,
  input: { ownerId: UserId; stepId: string; childProcessId: ProcessId },
): Promise<Step> {
  const [live, archived] = await Promise.all([
    processes.listProcesses(input.ownerId),
    processes.listArchivedProcesses(input.ownerId),
  ]);
  let prior: Step | null = null;
  let parentProcessId: ProcessId | null = null;
  for (const process of [...live, ...archived]) {
    const steps = await processes.listSteps(process.id);
    const match = steps.find((step) => step.id === input.stepId);
    if (match) {
      prior = match;
      parentProcessId = process.id;
      break;
    }
  }
  if (!prior || !parentProcessId) {
    throw new Error(`Step not found: ${input.stepId}`);
  }

  if (prior.childProcessId === input.childProcessId) {
    return prior;
  }

  const isFirstIncludeForUser = !(await userHasInclude(processes, input.ownerId));
  const updated = await processes.updateStep(input.stepId, {
    childProcessId: input.childProcessId,
  });
  await trackAnalyticsEvent(analytics, 'process_included', {
    ...accountEventProps(input.ownerId),
    parent_process_id: parentProcessId,
    child_process_id: input.childProcessId,
    is_first_include_for_user: isFirstIncludeForUser,
  });
  return updated;
}

/**
 * Open (or resume) a run. Emits `run_opened` only when a new in-progress run is
 * created — resumes / focus reloads that return the same run do not re-fire.
 */
export async function openRunWithAnalytics(
  analytics: AnalyticsPort,
  ledger: ActivationLedger,
  runs: RunRepository,
  input: { processId: ProcessId; ownerId: UserId },
): Promise<Run> {
  const existing = await runs.getInProgressRun(input.processId);
  const run = await runs.openRun(input.processId);
  if (existing) return run;

  const isFirstRunForUser = ledger.claimFirst(input.ownerId, 'run_opened');
  const isFirstRunForProcess = ledger.claimFirst(input.ownerId, `run_opened:${input.processId}`);
  await trackAnalyticsEvent(analytics, 'run_opened', {
    ...accountEventProps(input.ownerId),
    run_id: run.id,
    process_id: input.processId,
    is_first_run_for_user: isFirstRunForUser,
    is_first_run_for_process: isFirstRunForProcess,
  });
  return run;
}

type CheckRunStepInput = {
  userId: UserId;
  runId: string;
  processId: ProcessId;
  stepId: string;
  occurrencePath: string;
  nodes: readonly RunNode[];
  previouslyChecked: ReadonlySet<string>;
  /** When true, skip check + completion (already complete before this action). */
  alreadyComplete?: boolean;
};

/**
 * Check a run step and emit `run_completed` once when the action transitions
 * incomplete → complete. Does not include step body text.
 */
export async function checkRunStepWithAnalytics(
  analytics: AnalyticsPort,
  ledger: ActivationLedger,
  runs: RunRepository,
  input: CheckRunStepInput,
): Promise<void> {
  if (input.previouslyChecked.has(input.occurrencePath)) {
    return;
  }

  const wasComplete =
    input.alreadyComplete ?? isRunComplete(input.nodes, input.previouslyChecked);
  await runs.check(input.runId, input.stepId, input.occurrencePath);
  const nextChecked = new Set(input.previouslyChecked);
  nextChecked.add(input.occurrencePath);
  const nowComplete = isRunComplete(input.nodes, nextChecked);

  if (wasComplete || !nowComplete) return;

  const isFirstCompletionForUser = ledger.claimFirst(input.userId, 'run_completed');
  const includedProcessCount = countIncludesInNodes(input.nodes);
  await trackAnalyticsEvent(analytics, 'run_completed', {
    ...accountEventProps(input.userId),
    run_id: input.runId,
    process_id: input.processId,
    is_first_completion_for_user: isFirstCompletionForUser,
    checked_step_count: nextChecked.size,
    included_process_count: includedProcessCount,
  });
}

function countIncludesInNodes(nodes: readonly RunNode[]): number {
  let count = 0;
  const walk = (list: readonly RunNode[]) => {
    for (const node of list) {
      if (node.include) {
        count += 1;
        walk(node.include.nodes);
      }
    }
  };
  walk(nodes);
  return count;
}
