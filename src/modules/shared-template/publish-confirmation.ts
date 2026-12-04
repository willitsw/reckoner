import type { ProcessId, UserId } from '@/src/domain/types';
import { snapshotFromProcess } from '@/src/modules/shared-template/snapshot-from-process';
import type { ProcessRepository } from '@/src/ports/process-repository';
import {
  TEMPLATE_CATEGORIES,
  type PublicTemplateProcess,
  type TemplateCategory,
} from '@/src/ports/shared-template';

/** Author-facing labels for allowlisted template categories. */
export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  photography: 'Photography',
  cycling: 'Cycling',
  '3d_printing': '3D printing',
  camping: 'Camping',
  makers: 'Makers',
  other: 'Other',
  unknown: 'Unknown',
};

/** Categories offered in the publish confirmation picker (all allowlisted). */
export const PUBLISHABLE_TEMPLATE_CATEGORIES: readonly TemplateCategory[] = TEMPLATE_CATEGORIES;

export type PublishConfirmationPreview = {
  title: string;
  notes: string;
  rootKey: string;
  hasNestedInclude: boolean;
  processes: PublicTemplateProcess[];
  /** Explicit v1 product rule — confirmation UI must surface this. */
  mediaExcluded: true;
};

/**
 * Exact public fields that will be snapshotted on publish.
 * Call this before SharedTemplatePort.publishFromProcess so the author reviews
 * title, notes, step bodies/notes/URLs, and nested titles with no silent live share.
 */
export async function buildPublishConfirmation(
  processes: ProcessRepository,
  options: { processId: ProcessId; publisherUserId: UserId },
): Promise<PublishConfirmationPreview> {
  const snapshot = await snapshotFromProcess(
    processes,
    options.processId,
    options.publisherUserId,
  );
  const root = snapshot.processes.find((process) => process.key === snapshot.rootKey);
  return {
    title: root?.title ?? '',
    notes: root?.notes ?? '',
    rootKey: snapshot.rootKey,
    hasNestedInclude: snapshot.hasNestedInclude,
    processes: snapshot.processes,
    mediaExcluded: true,
  };
}

/** Stable URL slug suggestion from a process title (author may edit before publish). */
export function suggestTemplateSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function isTemplateCategory(value: string): value is TemplateCategory {
  return (TEMPLATE_CATEGORIES as readonly string[]).includes(value);
}
