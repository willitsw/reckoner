import type { SupabaseClient } from '@supabase/supabase-js';

import { createExpoBiometricAdapter } from '@/src/adapters/expo/biometric';
import { createHttpEarlyAccessSignupAdapter } from '@/src/adapters/http/early-access-signup';
import { createLocalGrowthAttributionStore } from '@/src/adapters/local/growth-attribution';
import { createLocalPendingTemplateImportStore } from '@/src/adapters/local/pending-template-import';
import { createMemoryAccountAdapter } from '@/src/adapters/memory/account';
import {
  createConsoleAnalyticsAdapter,
  createNoOpAnalyticsAdapter,
} from '@/src/adapters/memory/analytics';
import { createMemoryAuthAdapter } from '@/src/adapters/memory/auth';
import { createMemoryEarlyAccessSignupAdapter } from '@/src/adapters/memory/early-access-signup';
import { createAlwaysFreeEntitlement } from '@/src/adapters/memory/entitlement';
import { createMemoryMediaUploadQueue } from '@/src/adapters/memory/media-upload-queue';
import { createMemoryLibrary } from '@/src/adapters/memory/process-repository';
import {
  createMemorySharedTemplateAdapter,
  type MemorySharedTemplateAdapter,
} from '@/src/adapters/memory/shared-template';
import { seedOfficialSharedTemplates } from '@/src/dev/official-shared-templates';
import {
  createPowerSyncLibrary,
  createSupabasePowerSyncConnector,
  isPowerSyncConfigured,
  openAppPowerSyncDatabase,
} from '@/src/adapters/powersync';
import { createSupabaseAccountAdapter } from '@/src/adapters/supabase/account';
import { createSupabaseAuthAdapter } from '@/src/adapters/supabase/auth';
import { createSupabaseClient } from '@/src/adapters/supabase/client';
import {
  createSupabaseStorageMediaRepository,
  readLocalMediaFile,
} from '@/src/adapters/supabase/media-repository';
import { installE2EOnlineSeam, readIsOnline } from '@/src/di/e2e-online-seam';
import { withLocalWipe, withSignOutLocalWipe } from '@/src/modules/account/with-local-wipe';
import {
  createMemoryActivationLedger,
  type ActivationLedger,
} from '@/src/modules/analytics/activation-ledger';
import type { PendingTemplateImportStore } from '@/src/modules/shared-template/import-public-template';
import type { AccountPort } from '@/src/ports/account';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type { AuthPort } from '@/src/ports/auth';
import type { BiometricPort } from '@/src/ports/biometric';
import type { EarlyAccessSignupPort } from '@/src/ports/early-access-signup';
import type { EntitlementPort } from '@/src/ports/entitlement';
import type { GrowthAttributionPort } from '@/src/ports/growth-attribution';
import type { MediaRepository } from '@/src/ports/media-repository';
import type { MediaUploadQueue } from '@/src/ports/media-upload-queue';
import type { ProcessRepository } from '@/src/ports/process-repository';
import type { RunRepository } from '@/src/ports/run-repository';
import type { SharedTemplatePort } from '@/src/ports/shared-template';

export type AppContainer = {
  auth: AuthPort;
  account: AccountPort;
  biometrics: BiometricPort;
  processes: ProcessRepository;
  runs: RunRepository;
  media: MediaRepository;
  /** Device-local pending uploads; drain uses online MediaRepository when configured. */
  mediaUploadQueue: MediaUploadQueue;
  entitlements: EntitlementPort;
  /** Early-access waitlist (landing page). HTTP when submit URL is set; else memory. */
  earlyAccess: EarlyAccessSignupPort;
  /**
   * Product analytics (METRICS-002). No-op by default; console when
   * EXPO_PUBLIC_ANALYTICS_CONSOLE=1. Never a vendor SDK in feature code.
   */
  analytics: AnalyticsPort;
  /**
   * Landing→app growth attribution handoff (METRICS-004). Device-local only;
   * no email or free-text checklist content.
   */
  growthAttribution: GrowthAttributionPort;
  /**
   * Session-local first-flag ledger for activation events (METRICS-003).
   * Not durable across reinstalls; vendor adapters may replace this later.
   */
  activationLedger: ActivationLedger;
  /**
   * Public shared templates (GROWTH-007). Memory snapshots until a Supabase /
   * seed adapter lands; never grants anon reads of live process rows.
   */
  sharedTemplate: SharedTemplatePort;
  /**
   * Opaque template_id handoff for signed-out import CTA → auth resume
   * (reckoner-8dw.18). Device-local only; never stores checklist body.
   */
  pendingTemplateImport: PendingTemplateImportStore;
  /** True when Supabase env is present. */
  supabaseConfigured: boolean;
  /** True when PowerSync + Supabase env select the sync process/run adapters. */
  powerSyncConfigured: boolean;
};

let container: AppContainer | null = null;

/**
 * Online Storage + `media_assets` MediaRepository. Used by the upload queue
 * drain path. Not the app default for listing — features keep using memory/`media`
 * until PowerSync media rows land; capture should enqueue then drain.
 */
export function createOnlineMediaRepository(
  client: SupabaseClient,
  processes: ProcessRepository,
): MediaRepository {
  return createSupabaseStorageMediaRepository(client, {
    processes,
    readLocalFile: readLocalMediaFile,
  });
}

/**
 * Composition root. Auth uses Supabase when env is set.
 * Processes + runs use PowerSync when PowerSync URL + Supabase are configured; else memory.
 * Media stays memory until synced media lands (shared AppSchema already includes the table).
 * Upload queue drains through {@link createOnlineMediaRepository} when Supabase is configured;
 * otherwise drain targets the memory media adapter (CI / offline-dev).
 * Sign-out and account delete both wipe local library (PowerSync disconnectAndClear) and the queue.
 */
export function getContainer(): AppContainer {
  if (container) return container;

  const supabase = createSupabaseClient();
  const auth = supabase ? createSupabaseAuthAdapter(supabase) : createMemoryAuthAdapter();
  const memory = createMemoryLibrary();
  const powerSyncConfigured = Boolean(supabase && isPowerSyncConfigured());

  let processes: ProcessRepository = memory.processes;
  let runs: RunRepository = memory.runs;
  if (powerSyncConfigured && supabase) {
    const powerSyncUrl = process.env.EXPO_PUBLIC_POWERSYNC_URL!;
    const connector = createSupabasePowerSyncConnector({ supabase, powerSyncUrl });
    const syncLibrary = createPowerSyncLibrary({
      openDb: async () => {
        const db = await openAppPowerSyncDatabase();
        await db.connect(connector);
        return db;
      },
    });
    processes = syncLibrary.processes;
    runs = syncLibrary.runs;
  }

  const account = supabase ? createSupabaseAccountAdapter(supabase) : createMemoryAccountAdapter(auth);

  // Feature-facing media stays memory for list/UI until synced media lands.
  // Queue drain uses the online Storage+row path when Supabase is configured.
  const uploadMedia: MediaRepository =
    supabase !== null ? createOnlineMediaRepository(supabase, processes) : memory.media;
  const mediaUploadQueue = createMemoryMediaUploadQueue({
    media: uploadMedia,
    // Navigator is unavailable in some RN/Node contexts; default online and let
    // Storage failures drive retry/backoff. Playwright can override via the
    // composition-root E2E seam (EXPO_PUBLIC_E2E=1 → window.__reckonerE2E).
    isOnline: readIsOnline,
  });

  const wipeExtras = [mediaUploadQueue];

  const earlyAccessSubmitUrl = process.env.EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL?.trim();
  const earlyAccess: EarlyAccessSignupPort = earlyAccessSubmitUrl
    ? createHttpEarlyAccessSignupAdapter({ submitUrl: earlyAccessSubmitUrl })
    : createMemoryEarlyAccessSignupAdapter();

  // No vendor yet (METRICS-002). Console for local inspection; no-op otherwise —
  // never sends production analytics or needs credentials. Offline events are
  // dropped intentionally until a vendor adapter queues them (METRICS-003).
  const analytics: AnalyticsPort =
    process.env.EXPO_PUBLIC_ANALYTICS_CONSOLE === '1'
      ? createConsoleAnalyticsAdapter()
      : createNoOpAnalyticsAdapter();

  // Device-local UTM/hobby handoff for METRICS-004 (joins to activation later).
  const growthAttribution: GrowthAttributionPort = createLocalGrowthAttributionStore();

  // Public template snapshots (GROWTH-007). Memory until a Supabase adapter lands.
  // Official launch niches are seeded offline so `/t/...` works without E2E.
  const sharedTemplate: MemorySharedTemplateAdapter = createMemorySharedTemplateAdapter({
    processes,
  });
  seedOfficialSharedTemplates(sharedTemplate);

  // Signed-out CTA → early-access/auth → import resume (opaque id only).
  const pendingTemplateImport = createLocalPendingTemplateImportStore();

  installE2EOnlineSeam({
    drain: () => mediaUploadQueue.drain(),
    listPending: () => mediaUploadQueue.listPending(),
    seedSharedTemplate: (input) => sharedTemplate.seedPublished(input),
    loadPendingTemplateImport: async () => {
      const pending = await pendingTemplateImport.load();
      if (!pending) return null;
      return {
        templateId: pending.templateId,
        ...(pending.category ? { category: pending.category } : {}),
      };
    },
    listProcessTitles: async (ownerId) => {
      const list = await processes.listProcesses(ownerId);
      return list.map((process) => process.title);
    },
  });

  container = {
    auth: withSignOutLocalWipe(auth, processes, wipeExtras),
    account: withLocalWipe(account, processes, wipeExtras),
    biometrics: createExpoBiometricAdapter(),
    processes,
    runs,
    media: memory.media,
    mediaUploadQueue,
    entitlements: createAlwaysFreeEntitlement(),
    earlyAccess,
    analytics,
    growthAttribution,
    activationLedger: createMemoryActivationLedger(),
    sharedTemplate,
    pendingTemplateImport,
    supabaseConfigured: supabase !== null,
    powerSyncConfigured,
  };

  return container;
}

/** Test helper — reset singleton between tests. */
export function resetContainerForTests() {
  container = null;
}
