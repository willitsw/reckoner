import type { MediaUploadDrainResult, PendingMediaUpload } from '@/src/ports/media-upload-queue';

/**
 * Playwright-only online/offline control at the composition root.
 *
 * Choice for reckoner-jt4.4.5.6: a test-only seam (not Playwright's context
 * offline mode, and not pre-seeding the queue). Feature modules keep calling
 * getContainer() unchanged; only `isOnline` wiring and this optional window
 * handle are E2E-aware when EXPO_PUBLIC_E2E=1.
 */
export type ReckonerE2EOnlineSeam = {
  /** null = fall through to navigator.onLine / default online. */
  getOverride: () => boolean | null;
  setOnline: (online: boolean | null) => void;
  drainUploads: () => Promise<MediaUploadDrainResult>;
  listPending: () => Promise<PendingMediaUpload[]>;
  /** List live process titles for an owner (tests / diagnostics). */
  listProcessTitles?: (ownerId: string) => Promise<string[]>;
};

const E2E_FLAG = 'EXPO_PUBLIC_E2E';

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
    listProcessTitles: deps.listProcessTitles,
  };

  (globalThis as typeof globalThis & { __reckonerE2E?: ReckonerE2EOnlineSeam }).__reckonerE2E =
    seam;
}

/** Reset override between isolated unit tests of the seam. */
export function resetE2EOnlineSeamForTests(): void {
  onlineOverride = null;
}
