import type { ProcessId, StepKind, UserId } from '@/src/domain/types';

/**
 * Public template sharing (GROWTH-007 / reckoner-8dw.14).
 * Feature code depends on this port only; snapshot storage adapters live at the edge.
 *
 * Design: docs/template-sharing.md — publish an explicit public snapshot, never
 * grant anon read of live `processes` / `steps` / `runs` rows.
 */

/** Allowlisted categories for `/t/{category}/{slug}` and analytics. */
export const TEMPLATE_CATEGORIES = [
  'photography',
  'cycling',
  '3d_printing',
  'camping',
  'makers',
  'other',
  'unknown',
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export type SharedTemplateId = string;

/** One step in a public snapshot — no live private foreign keys. */
export type PublicTemplateStep = {
  body: string;
  kind: StepKind;
  optional: boolean;
  notes: string;
  url: string | null;
  position: string;
  /** Snapshot-local key of a nested child process, if this step includes one. */
  childKey: string | null;
};

/** Nested process payload inside a public template (self-contained). */
export type PublicTemplateProcess = {
  key: string;
  title: string;
  notes: string;
  steps: PublicTemplateStep[];
};

/**
 * Anon-readable public DTO.
 * Omits owner ids, library UX flags (pin/archive/delete), media, runs,
 * and live `childProcessId` foreign keys into private rows.
 */
export type PublicSharedTemplate = {
  id: SharedTemplateId;
  category: TemplateCategory;
  slug: string;
  title: string;
  notes: string;
  attributionName: string;
  publishedAt: string;
  updatedAt: string;
  hasNestedInclude: boolean;
  rootKey: string;
  processes: PublicTemplateProcess[];
};

export type PublishFromProcessOptions = {
  category: TemplateCategory;
  slug: string;
  attributionName: string;
  /** Must own the root process (and nested includes that are snapshotted). */
  publisherUserId: UserId;
};

export type RepublishOptions = {
  /** Must own the source process. */
  publisherUserId: UserId;
  /** Optional new slug; defaults to keeping the existing slug. */
  slug?: string;
  attributionName?: string;
  /** Process to re-snapshot from; defaults to the original source process. */
  processId?: ProcessId;
};

export type ListPublicSharedTemplatesFilter = {
  category?: TemplateCategory;
  /** Case-insensitive match against title, notes, or slug. */
  query?: string;
};

/**
 * Result of importing a published snapshot into a signed-in library.
 * Use `rootProcessId` as `resulting_process_id` for `template_imported`.
 */
export type ImportToLibraryResult = {
  rootProcessId: ProcessId;
  /** All created process ids (root first, then nested children). */
  processIds: ProcessId[];
};

export interface SharedTemplatePort {
  /** Published snapshot only; returns null when missing or unpublished. */
  getBySlug(category: TemplateCategory, slug: string): Promise<PublicSharedTemplate | null>;
  /**
   * Author lookup: published snapshot for a private source process, if any.
   * Returns null when missing, unpublished, or not owned by `publisherUserId`.
   */
  getBySourceProcess(
    processId: ProcessId,
    publisherUserId: UserId,
  ): Promise<PublicSharedTemplate | null>;
  listPublic(filter?: ListPublicSharedTemplatesFilter): Promise<PublicSharedTemplate[]>;
  /** Authz: publisher must own the process. Snapshots nested owned includes. */
  publishFromProcess(
    processId: ProcessId,
    options: PublishFromProcessOptions,
  ): Promise<PublicSharedTemplate>;
  /** Soft-hide the public page; does not delete importer copies. */
  unpublish(templateId: SharedTemplateId): Promise<void>;
  /** Refresh snapshot payload (same id); restores published status. */
  republish(templateId: SharedTemplateId, options: RepublishOptions): Promise<PublicSharedTemplate>;
  /**
   * Deep-copy the published snapshot into the importer's library via
   * ProcessRepository. Rows are normal editable processes owned by `ownerId`.
   */
  importToLibrary(templateId: SharedTemplateId, ownerId: UserId): Promise<ImportToLibraryResult>;
}
