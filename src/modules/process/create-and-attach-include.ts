import type { Process } from '@/src/domain/types';
import {
  attachIncludeWithAnalytics,
  createProcessWithAnalytics,
} from '@/src/modules/analytics/activation';
import { createNoOpAnalyticsAdapter } from '@/src/adapters/memory/analytics';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type { EntitlementPort } from '@/src/ports/entitlement';
import type { ProcessRepository } from '@/src/ports/process-repository';

/**
 * Create a blank process and attach it as a live include on `stepId`.
 * If attach fails, soft-delete the orphan so the library stays clean.
 * Emits `process_created` + `process_included` via AnalyticsPort when provided.
 */
export async function createAndAttachInclude(
  entitlements: EntitlementPort,
  processes: ProcessRepository,
  input: { ownerId: string; stepId: string },
  analytics: AnalyticsPort = createNoOpAnalyticsAdapter(),
): Promise<Process> {
  const created = await createProcessWithAnalytics(analytics, entitlements, processes, {
    ownerId: input.ownerId,
    title: '',
    source: 'blank',
  });
  try {
    await attachIncludeWithAnalytics(analytics, processes, {
      ownerId: input.ownerId,
      stepId: input.stepId,
      childProcessId: created.id,
    });
  } catch (error) {
    await processes.deleteProcess(created.id);
    throw error;
  }
  return created;
}
