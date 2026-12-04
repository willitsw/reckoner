import { accountEventProps } from '@/src/modules/analytics/common-props';
import { trackAnalyticsEvent } from '@/src/modules/analytics/track-event';
import type { ProcessId, UserId } from '@/src/domain/types';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type { ProcessRepository } from '@/src/ports/process-repository';
import type {
  ImportToLibraryResult,
  SharedTemplateId,
  SharedTemplatePort,
  TemplateCategory,
} from '@/src/ports/shared-template';

/** Opaque pending import intent — never store checklist body/titles here. */
export type PendingTemplateImport = {
  templateId: SharedTemplateId;
  savedAt: string;
  /** Allowlisted category for analytics resume when list lookup is unavailable. */
  category?: TemplateCategory;
};

/**
 * Device-local handoff for signed-out CTA → auth → import.
 * Implementations: memory (tests), AsyncStorage (app).
 */
export type PendingTemplateImportStore = {
  save(pending: PendingTemplateImport): Promise<void>;
  load(): Promise<PendingTemplateImport | null>;
  clear(): Promise<void>;
};

export type ImportPublicTemplateResult = ImportToLibraryResult & {
  /** True when this call emitted `template_imported` / `process_created`. */
  tracked: boolean;
};

export type ImportPublicTemplateOptions = {
  sharedTemplate: SharedTemplatePort;
  analytics: AnalyticsPort;
  processes: ProcessRepository;
  templateId: SharedTemplateId;
  ownerId: UserId;
  /** Prefer caller-known allowlisted meta (public page already loaded the DTO). */
  templateCategory?: TemplateCategory;
  hasNestedInclude?: boolean;
  /**
   * Session ledger so a remount holding `existingResult` does not re-emit
   * analytics for the same successful import action.
   */
  importLedger?: Set<string>;
  /** Prior successful result from this session (re-render / remount). */
  existingResult?: ImportToLibraryResult;
  now?: () => Date;
};

export type ResumePendingTemplateImportOptions = {
  pending: PendingTemplateImportStore;
  sharedTemplate: SharedTemplatePort;
  analytics: AnalyticsPort;
  processes: ProcessRepository;
  ownerId: UserId;
  importLedger?: Set<string>;
  now?: () => Date;
};

function ledgerKey(ownerId: UserId, templateId: SharedTemplateId, rootProcessId: ProcessId): string {
  return `${ownerId}:${templateId}:${rootProcessId}`;
}

async function countOwnedProcesses(processes: ProcessRepository, ownerId: UserId): Promise<number> {
  const [live, archived] = await Promise.all([
    processes.listProcesses(ownerId),
    processes.listArchivedProcesses(ownerId),
  ]);
  return live.length + archived.length;
}

async function emitImportAnalytics(
  options: ImportPublicTemplateOptions,
  imported: ImportToLibraryResult,
  templateCategory: string,
  hasNestedInclude: boolean,
): Promise<void> {
  const occurredAt = (options.now ?? (() => new Date()))().toISOString();
  const common = accountEventProps(options.ownerId, occurredAt);

  await trackAnalyticsEvent(options.analytics, 'template_imported', {
    ...common,
    template_id: options.templateId,
    template_category: templateCategory,
    resulting_process_id: imported.rootProcessId,
    has_nested_include: hasNestedInclude,
  });

  const priorCount = await countOwnedProcesses(options.processes, options.ownerId);
  // Processes already exist from importToLibrary; derive first-flag from counts
  // before this batch (priorCount - processIds.length).
  const countBeforeBatch = Math.max(0, priorCount - imported.processIds.length);

  for (let index = 0; index < imported.processIds.length; index += 1) {
    const processId = imported.processIds[index]!;
    await trackAnalyticsEvent(options.analytics, 'process_created', {
      ...common,
      process_id: processId,
      is_first_process: countBeforeBatch === 0 && index === 0,
      source: 'template_import',
    });
  }
}

/**
 * Deep-copy a published snapshot into the signed-in library and emit taxonomy
 * events once per successful import action.
 *
 * Properties follow docs/analytics-taxonomy.md: opaque ids + allowlisted
 * category only — never titles, notes, step bodies, or URLs.
 */
export async function importPublicTemplate(
  options: ImportPublicTemplateOptions,
): Promise<ImportPublicTemplateResult> {
  if (options.existingResult) {
    const key = ledgerKey(
      options.ownerId,
      options.templateId,
      options.existingResult.rootProcessId,
    );
    if (options.importLedger?.has(key)) {
      return { ...options.existingResult, tracked: false };
    }
  }

  const imported = await options.sharedTemplate.importToLibrary(options.templateId, options.ownerId);
  const key = ledgerKey(options.ownerId, options.templateId, imported.rootProcessId);

  if (options.importLedger?.has(key)) {
    return { ...imported, tracked: false };
  }

  let category = options.templateCategory ?? 'unknown';
  let hasNested = options.hasNestedInclude ?? false;
  if (options.templateCategory === undefined || options.hasNestedInclude === undefined) {
    const listed = await options.sharedTemplate.listPublic();
    const meta = listed.find((template) => template.id === options.templateId);
    if (meta) {
      category = options.templateCategory ?? meta.category;
      hasNested = options.hasNestedInclude ?? meta.hasNestedInclude;
    }
  }

  try {
    await emitImportAnalytics(options, imported, category, hasNested);
  } catch {
    // Analytics must not roll back a successful library import.
  }

  options.importLedger?.add(key);
  return { ...imported, tracked: true };
}

/**
 * After interactive sign-in: if a pending opaque template_id was stored across
 * early-access/auth handoff, import once and clear the pending intent.
 */
export async function resumePendingTemplateImport(
  options: ResumePendingTemplateImportOptions,
): Promise<ImportPublicTemplateResult | null> {
  const pending = await options.pending.load();
  if (!pending?.templateId?.trim()) {
    return null;
  }

  try {
    const result = await importPublicTemplate({
      sharedTemplate: options.sharedTemplate,
      analytics: options.analytics,
      processes: options.processes,
      templateId: pending.templateId,
      ownerId: options.ownerId,
      templateCategory: pending.category,
      importLedger: options.importLedger,
      now: options.now,
    });
    await options.pending.clear();
    return result;
  } catch (error) {
    // Leave pending in place so a later session can retry a transient failure.
    throw error;
  }
}

/** In-memory pending-import store for TDD. */
export function createMemoryPendingTemplateImportStore(): PendingTemplateImportStore {
  let current: PendingTemplateImport | null = null;
  return {
    async save(pending) {
      current = { templateId: pending.templateId, savedAt: pending.savedAt };
    },
    async load() {
      return current ? { ...current } : null;
    },
    async clear() {
      current = null;
    },
  };
}
