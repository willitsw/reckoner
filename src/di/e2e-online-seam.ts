import type { MediaUploadDrainResult, PendingMediaUpload } from '@/src/ports/media-upload-queue';
import type { SeedPublishedSharedTemplateInput } from '@/src/adapters/memory/shared-template';
import type { PublicSharedTemplate } from '@/src/ports/shared-template';

/**
 * Playwright-only online/offline + shared-template seed control at the
 * composition root.
 *
 * Choice for reckoner-jt4.4.5.6: a test-only seam (not Playwright's context
 * offline mode, and not pre-seeding the queue). Feature modules keep calling
 * getContainer() unchanged; only `isOnline` wiring and this optional window
 * handle are E2E-aware when EXPO_PUBLIC_E2E=1.
 *
 * `seedSharedTemplate` supports public `/t/...` page E2E before a durable
 * snapshot store exists (reckoner-8dw.17).
 */
export type ReckonerE2EOnlineSeam = {
  /** null = fall through to navigator.onLine / default online. */
  getOverride: () => boolean | null;
  setOnline: (online: boolean | null) => void;
  drainUploads: () => Promise<MediaUploadDrainResult>;
  listPending: () => Promise<PendingMediaUpload[]>;
  seedSharedTemplate: (input: SeedPublishedSharedTemplateInput) => PublicSharedTemplate;
  /** Opaque pending template-import intent (tests / diagnostics). */
  loadPendingTemplateImport?: () => Promise<{ templateId: string; category?: string } | null>;
  /** List live process titles for an owner (tests / diagnostics). */
  listProcessTitles?: (ownerId: string) => Promise<string[]>;
};

const E2E_FLAG = 'EXPO_PUBLIC_E2E';

/** Browser event so public template screens re-fetch after an in-memory seed. */
export const E2E_SHARED_TEMPLATE_SEEDED_EVENT = 'reckoner:shared-template-seeded';

let onlineOverride: boolean | null = null;

export function isE2EHarnessEnabled(): boolean {
  return process.env[E2E_FLAG] === '1';
}

/** Online signal for the media upload queue. Honors E2E override when enabled. */
export function readIsOnline(): boolean {
  if (isE2EHarnessEnabled() && onlineOverride !== null) {
    return onlineOverride;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

/** Install `window.__reckonerE2E` when the Playwright harness is active. */
export function installE2EOnlineSeam(deps: {
  drain: () => Promise<MediaUploadDrainResult>;
  listPending: () => Promise<PendingMediaUpload[]>;
  seedSharedTemplate: (input: SeedPublishedSharedTemplateInput) => PublicSharedTemplate;
  loadPendingTemplateImport?: () => Promise<{ templateId: string; category?: string } | null>;
  listProcessTitles?: (ownerId: string) => Promise<string[]>;
}): void {
  if (!isE2EHarnessEnabled()) return;
  if (typeof globalThis === 'undefined') return;

  const seam: ReckonerE2EOnlineSeam = {
    getOverride: () => onlineOverride,
    setOnline: (online) => {
      onlineOverride = online;
    },
    drainUploads: deps.drain,
    listPending: deps.listPending,
    seedSharedTemplate: (input) => {
      const seeded = deps.seedSharedTemplate(input);
      if (typeof globalThis !== 'undefined' && 'dispatchEvent' in globalThis) {
        globalThis.dispatchEvent(new Event(E2E_SHARED_TEMPLATE_SEEDED_EVENT));
      }
      return seeded;
    },
    loadPendingTemplateImport: deps.loadPendingTemplateImport,
    listProcessTitles: deps.listProcessTitles,
  };

  (globalThis as typeof globalThis & { __reckonerE2E?: ReckonerE2EOnlineSeam }).__reckonerE2E =
    seam;
}

/** Reset override between isolated unit tests of the seam. */
export function resetE2EOnlineSeamForTests(): void {
  onlineOverride = null;
}
