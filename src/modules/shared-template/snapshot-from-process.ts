import type { ProcessId, UserId } from '@/src/domain/types';
import type { ProcessRepository } from '@/src/ports/process-repository';
import type { PublicTemplateProcess } from '@/src/ports/shared-template';

export type ProcessPublishSnapshot = {
  rootKey: string;
  processes: PublicTemplateProcess[];
  hasNestedInclude: boolean;
};

/**
 * Build the public snapshot payload from owned private processes.
 * Media, runs, library flags, and live childProcessId FKs are never included.
 * Cross-owner includes are omitted (v1).
 */
export async function snapshotFromProcess(
  processes: ProcessRepository,
  processId: ProcessId,
  publisherUserId: UserId,
): Promise<ProcessPublishSnapshot> {
  const root = await processes.getProcess(processId);
  if (!root || root.deletedAt) {
    throw new Error(`Process not found: ${processId}`);
  }
  if (root.ownerId !== publisherUserId) {
    throw new Error('Only the process owner can publish a shared template.');
  }

  const keyByProcessId = new Map<ProcessId, string>();
  const orderedIds: ProcessId[] = [];
  const visited = new Set<ProcessId>();
  const queue: ProcessId[] = [processId];

  while (queue.length > 0) {
    const currentId = queue.shift() as ProcessId;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const current = await processes.getProcess(currentId);
    if (!current || current.deletedAt) {
      if (currentId === processId) {
        throw new Error(`Process not found: ${processId}`);
      }
      // Unreadable nested edges are omitted from the snapshot (v1).
      continue;
    }
    if (current.ownerId !== publisherUserId) {
      if (currentId === processId) {
        throw new Error('Only the process owner can publish a shared template.');
      }
      // Cross-owner includes are out of scope for v1 — omit the edge.
      continue;
    }

    const key = currentId === processId ? 'root' : `nested_${keyByProcessId.size}`;
    keyByProcessId.set(currentId, key);
    orderedIds.push(currentId);

    const steps = await processes.listSteps(currentId);
    for (const step of steps) {
      if (step.childProcessId && !visited.has(step.childProcessId)) {
        queue.push(step.childProcessId);
      }
    }
  }

  if (!keyByProcessId.has(processId)) {
    throw new Error('Only the process owner can publish a shared template.');
  }

  const snapshotProcesses: PublicTemplateProcess[] = [];
  let hasNestedInclude = false;

  for (const idForProcess of orderedIds) {
    const process = await processes.getProcess(idForProcess);
    if (!process) continue;
    const key = keyByProcessId.get(idForProcess) as string;
    const steps = await processes.listSteps(idForProcess);
    snapshotProcesses.push({
      key,
      title: process.title,
      notes: process.notes,
      steps: steps.map((step) => {
        let childKey: string | null = null;
        if (step.childProcessId) {
          childKey = keyByProcessId.get(step.childProcessId) ?? null;
          if (childKey) hasNestedInclude = true;
        }
        return {
          body: step.body,
          kind: step.kind,
          optional: step.optional,
          notes: step.notes,
          url: step.url,
          position: step.position,
          childKey,
        };
      }),
    });
  }

  return {
    rootKey: keyByProcessId.get(processId) as string,
    processes: snapshotProcesses,
    hasNestedInclude,
  };
}
