import type { ProcessId, UserId } from '@/src/domain/types';
import type { ProcessRepository } from '@/src/ports/process-repository';
import type {
  ImportToLibraryResult,
  ListPublicSharedTemplatesFilter,
  PublicSharedTemplate,
  PublicTemplateProcess,
  PublishFromProcessOptions,
  RepublishOptions,
  SharedTemplateId,
  SharedTemplatePort,
  TemplateCategory,
} from '@/src/ports/shared-template';

type SnapshotStatus = 'published' | 'unpublished';

type StoredSharedTemplate = {
  id: SharedTemplateId;
  category: TemplateCategory;
  slug: string;
  attributionName: string;
  /** Opaque publisher id for authz/metrics joins — never on the public DTO. */
  publisherUserId: UserId;
  sourceProcessId: ProcessId;
  status: SnapshotStatus;
  publishedAt: string;
  updatedAt: string;
  rootKey: string;
  processes: PublicTemplateProcess[];
  hasNestedInclude: boolean;
};

export type MemorySharedTemplateAdapterOptions = {
  processes: ProcessRepository;
};

/** Direct published snapshot insert for tests / E2E (no live process publish). */
export type SeedPublishedSharedTemplateInput = {
  id?: SharedTemplateId;
  category: TemplateCategory;
  slug: string;
  attributionName: string;
  title: string;
  notes?: string;
  hasNestedInclude?: boolean;
  rootKey?: string;
  processes?: PublicTemplateProcess[];
  publishedAt?: string;
  updatedAt?: string;
  publisherUserId?: UserId;
  sourceProcessId?: ProcessId;
};

export type MemorySharedTemplateAdapter = SharedTemplatePort & {
  seedPublished(input: SeedPublishedSharedTemplateInput): PublicSharedTemplate;
};

function nowIso() {
  return new Date().toISOString();
}

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function toPublic(record: StoredSharedTemplate): PublicSharedTemplate {
  return {
    id: record.id,
    category: record.category,
    slug: record.slug,
    title: record.processes.find((process) => process.key === record.rootKey)?.title ?? '',
    notes: record.processes.find((process) => process.key === record.rootKey)?.notes ?? '',
    attributionName: record.attributionName,
    publishedAt: record.publishedAt,
    updatedAt: record.updatedAt,
    hasNestedInclude: record.hasNestedInclude,
    rootKey: record.rootKey,
    processes: record.processes.map((process) => ({
      key: process.key,
      title: process.title,
      notes: process.notes,
      steps: process.steps.map((step) => ({
        body: step.body,
        kind: step.kind,
        optional: step.optional,
        notes: step.notes,
        url: step.url,
        position: step.position,
        childKey: step.childKey,
      })),
    })),
  };
}

/**
 * In-memory public template store for TDD / local UI.
 * Snapshots live separately from ProcessRepository — anon never reads live rows.
 */
export function createMemorySharedTemplateAdapter(
  options: MemorySharedTemplateAdapterOptions,
): MemorySharedTemplateAdapter {
  const { processes } = options;
  const templates = new Map<SharedTemplateId, StoredSharedTemplate>();

  function findBySlug(category: TemplateCategory, slug: string) {
    return [...templates.values()].find(
      (template) => template.category === category && template.slug === slug,
    );
  }

  function requireTemplate(templateId: SharedTemplateId) {
    const existing = templates.get(templateId);
    if (!existing) throw new Error(`Shared template not found: ${templateId}`);
    return existing;
  }

  async function snapshotFromProcess(
    processId: ProcessId,
    publisherUserId: UserId,
  ): Promise<{ rootKey: string; processes: PublicTemplateProcess[]; hasNestedInclude: boolean }> {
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

  return {
    seedPublished(input: SeedPublishedSharedTemplateInput): PublicSharedTemplate {
      const slug = input.slug.trim();
      if (!slug) throw new Error('A slug is required to seed a shared template.');
      const rootKey = input.rootKey ?? 'root';
      const timestamp = nowIso();
      const processesPayload: PublicTemplateProcess[] =
        input.processes ??
        [
          {
            key: rootKey,
            title: input.title,
            notes: input.notes ?? '',
            steps: [],
          },
        ];
      const record: StoredSharedTemplate = {
        id: input.id ?? id('tmpl'),
        category: input.category,
        slug,
        attributionName: input.attributionName,
        publisherUserId: input.publisherUserId ?? 'publisher_seed',
        sourceProcessId: input.sourceProcessId ?? id('proc'),
        status: 'published',
        publishedAt: input.publishedAt ?? timestamp,
        updatedAt: input.updatedAt ?? timestamp,
        rootKey,
        processes: processesPayload,
        hasNestedInclude: input.hasNestedInclude ?? false,
      };
      templates.set(record.id, record);
      return toPublic(record);
    },

    async getBySlug(category, slug) {
      const found = findBySlug(category, slug);
      if (!found || found.status !== 'published') return null;
      return toPublic(found);
    },

    async listPublic(filter: ListPublicSharedTemplatesFilter = {}) {
      const query = filter.query?.trim().toLowerCase() ?? '';
      return [...templates.values()]
        .filter((template) => template.status === 'published')
        .filter((template) => (filter.category ? template.category === filter.category : true))
        .filter((template) => {
          if (!query) return true;
          const root = template.processes.find((process) => process.key === template.rootKey);
          const haystack = [template.slug, root?.title ?? '', root?.notes ?? '']
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        })
        .map(toPublic)
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
    },

    async publishFromProcess(processId, options: PublishFromProcessOptions) {
      const slug = options.slug.trim();
      if (!slug) throw new Error('A slug is required to publish a shared template.');

      const existingSlug = findBySlug(options.category, slug);
      if (existingSlug && existingSlug.status === 'published') {
        throw new Error(`A published template already uses slug "${slug}" in this category.`);
      }

      const snapshot = await snapshotFromProcess(processId, options.publisherUserId);
      const timestamp = nowIso();
      const record: StoredSharedTemplate = {
        id: existingSlug?.id ?? id('tmpl'),
        category: options.category,
        slug,
        attributionName: options.attributionName,
        publisherUserId: options.publisherUserId,
        sourceProcessId: processId,
        status: 'published',
        publishedAt: existingSlug?.publishedAt ?? timestamp,
        updatedAt: timestamp,
        rootKey: snapshot.rootKey,
        processes: snapshot.processes,
        hasNestedInclude: snapshot.hasNestedInclude,
      };
      templates.set(record.id, record);
      return toPublic(record);
    },

    async unpublish(templateId) {
      const existing = requireTemplate(templateId);
      templates.set(templateId, {
        ...existing,
        status: 'unpublished',
        updatedAt: nowIso(),
      });
    },

    async republish(templateId, options: RepublishOptions) {
      const existing = requireTemplate(templateId);
      if (existing.publisherUserId !== options.publisherUserId) {
        throw new Error('Only the template publisher can republish.');
      }

      const processId = options.processId ?? existing.sourceProcessId;
      const slug = (options.slug ?? existing.slug).trim();
      if (!slug) throw new Error('A slug is required to republish a shared template.');

      const conflict = findBySlug(existing.category, slug);
      if (conflict && conflict.id !== existing.id && conflict.status === 'published') {
        throw new Error(`A published template already uses slug "${slug}" in this category.`);
      }

      const snapshot = await snapshotFromProcess(processId, options.publisherUserId);
      const timestamp = nowIso();
      const record: StoredSharedTemplate = {
        ...existing,
        slug,
        attributionName: options.attributionName ?? existing.attributionName,
        sourceProcessId: processId,
        status: 'published',
        publishedAt: existing.status === 'published' ? existing.publishedAt : timestamp,
        updatedAt: timestamp,
        rootKey: snapshot.rootKey,
        processes: snapshot.processes,
        hasNestedInclude: snapshot.hasNestedInclude,
      };
      templates.set(templateId, record);
      return toPublic(record);
    },

    async importToLibrary(templateId, ownerId): Promise<ImportToLibraryResult> {
      const existing = requireTemplate(templateId);
      if (existing.status !== 'published') {
        throw new Error('Only a published template can be imported.');
      }

      const idByKey = new Map<string, ProcessId>();
      const processIds: ProcessId[] = [];

      // Create processes first (children and root), then wire include edges.
      for (const snapshot of existing.processes) {
        const created = await processes.createProcess({
          ownerId,
          title: snapshot.title,
          notes: snapshot.notes,
        });
        idByKey.set(snapshot.key, created.id);
        processIds.push(created.id);
      }

      for (const snapshot of existing.processes) {
        const processId = idByKey.get(snapshot.key);
        if (!processId) continue;
        for (const step of snapshot.steps) {
          const childProcessId = step.childKey ? (idByKey.get(step.childKey) ?? null) : null;
          await processes.createStep({
            processId,
            body: step.body,
            kind: step.kind,
            optional: step.optional,
            notes: step.notes,
            url: step.url,
            position: step.position,
            childProcessId,
          });
        }
      }

      const rootProcessId = idByKey.get(existing.rootKey);
      if (!rootProcessId) {
        throw new Error('Published template is missing its root process snapshot.');
      }

      // Root first for analytics consumers, then remaining created ids.
      const ordered = [rootProcessId, ...processIds.filter((pid) => pid !== rootProcessId)];
      return { rootProcessId, processIds: ordered };
    },
  };
}
