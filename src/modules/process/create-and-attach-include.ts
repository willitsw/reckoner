import type { Process } from '@/src/domain/types';
import { createProcessWithEntitlement } from '@/src/modules/billing/create-process-with-entitlement';
import type { EntitlementPort } from '@/src/ports/entitlement';
import type { ProcessRepository } from '@/src/ports/process-repository';

/**
 * Create a blank process and attach it as a live include on `stepId`.
 * If attach fails, soft-delete the orphan so the library stays clean.
 */
export async function createAndAttachInclude(
  entitlements: EntitlementPort,
  processes: ProcessRepository,
  input: { ownerId: string; stepId: string },
): Promise<Process> {
  const created = await createProcessWithEntitlement(entitlements, processes, {
    ownerId: input.ownerId,
    title: '',
  });
  try {
    await processes.updateStep(input.stepId, { childProcessId: created.id });
  } catch (error) {
    await processes.deleteProcess(created.id);
    throw error;
  }
  return created;
}
