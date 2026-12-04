import type {
  PendingTemplateImport,
  PendingTemplateImportStore,
} from '@/src/modules/shared-template/import-public-template';
import type { TemplateCategory } from '@/src/ports/shared-template';
import { TEMPLATE_CATEGORIES } from '@/src/ports/shared-template';

const STORAGE_KEY = 'reckoner.pending-template-import';

/** Narrow storage surface (injectable so Node tests never load AsyncStorage). */
export type PendingTemplateImportStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type LocalPendingTemplateImportOptions = {
  storage?: PendingTemplateImportStorage;
};

function defaultStorage(): PendingTemplateImportStorage {
  // Lazy require so Node tests that inject `storage` never load the native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('@react-native-async-storage/async-storage') as
    | PendingTemplateImportStorage
    | { default: PendingTemplateImportStorage };
  return 'default' in mod && mod.default ? mod.default : (mod as PendingTemplateImportStorage);
}

function isTemplateCategory(value: unknown): value is TemplateCategory {
  return typeof value === 'string' && (TEMPLATE_CATEGORIES as readonly string[]).includes(value);
}

function asPending(value: unknown): PendingTemplateImport | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.templateId !== 'string' || !row.templateId.trim()) return null;
  if (typeof row.savedAt !== 'string' || !row.savedAt.trim()) return null;
  const pending: PendingTemplateImport = {
    templateId: row.templateId.trim(),
    savedAt: row.savedAt,
  };
  if (isTemplateCategory(row.category)) {
    pending.category = row.category;
  }
  return pending;
}

/**
 * Device-local opaque template_id handoff across early-access / auth.
 * Never stores checklist body, titles, notes, or URLs.
 *
 * Keeps a same-session memory mirror so CTA → early-access → sign-in resume
 * works even when AsyncStorage is slow/unavailable (e.g. some web E2E paths).
 */
export function createLocalPendingTemplateImportStore(
  options: LocalPendingTemplateImportOptions = {},
): PendingTemplateImportStore {
  const storage = options.storage ?? defaultStorage();
  let memory: PendingTemplateImport | null = null;

  return {
    async save(pending) {
      const payload: PendingTemplateImport = {
        templateId: pending.templateId,
        savedAt: pending.savedAt,
      };
      if (pending.category) payload.category = pending.category;
      memory = { ...payload };
      try {
        await storage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Memory mirror still holds the opaque id for this session.
      }
    },

    async load() {
      if (memory) return { ...memory };
      try {
        const raw = await storage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = asPending(JSON.parse(raw));
        if (parsed) memory = { ...parsed };
        return parsed;
      } catch {
        return null;
      }
    },

    async clear() {
      memory = null;
      try {
        await storage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage clear failures; memory mirror is already cleared.
      }
    },
  };
}
