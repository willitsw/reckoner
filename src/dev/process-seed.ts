import type { UserId } from '@/src/domain/types';
import type { ProcessRepository } from '@/src/ports/process-repository';

export type SeedProcessLibraryOptions = {
  /** When true, seed even if the owner already has live processes. */
  force?: boolean;
};

export type StepSpec = {
  body: string;
  kind?: 'action' | 'heading' | 'note';
  optional?: boolean;
  notes?: string;
  url?: string;
  /** Key of another process created in the same seed run. */
  include?: string;
};

export type ProcessSpec = {
  key: string;
  title: string;
  notes?: string;
  pin?: boolean;
  steps: StepSpec[];
};

/**
 * Materializes ProcessSpec rows through the process port as editable library
 * content. Safe to call repeatedly: no-ops when the owner already has live
 * processes unless `force` is set.
 */
export async function seedProcessSpecs(
  processes: ProcessRepository,
  ownerId: UserId,
  specs: readonly ProcessSpec[],
  options: SeedProcessLibraryOptions = {},
): Promise<{ seeded: boolean; count: number }> {
  const existing = await processes.listProcesses(ownerId);
  if (existing.length > 0 && !options.force) {
    return { seeded: false, count: existing.length };
  }

  const byKey = new Map<string, string>();

  for (const spec of specs) {
    const created = await processes.createProcess({
      ownerId,
      title: spec.title,
      notes: spec.notes,
    });
    byKey.set(spec.key, created.id);
  }

  for (const spec of specs) {
    const processId = byKey.get(spec.key);
    if (!processId) continue;

    for (const step of spec.steps) {
      const childProcessId = step.include ? (byKey.get(step.include) ?? null) : null;
      await processes.createStep({
        processId,
        body: step.body,
        kind: step.kind ?? 'action',
        optional: step.optional,
        notes: step.notes,
        url: step.url ?? null,
        childProcessId,
      });
    }

    if (spec.pin) {
      await processes.pinProcess(processId);
    }
  }

  return { seeded: true, count: specs.length };
}
