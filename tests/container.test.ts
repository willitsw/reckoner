import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';

type EnvKey =
  | 'EXPO_PUBLIC_SUPABASE_URL'
  | 'EXPO_PUBLIC_SUPABASE_ANON_KEY'
  | 'EXPO_PUBLIC_POWERSYNC_URL';

const ENV_KEYS: EnvKey[] = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'EXPO_PUBLIC_POWERSYNC_URL',
];

const memoryStorage = {
  map: new Map<string, string>(),
  async getItem(key: string) {
    return this.map.get(key) ?? null;
  },
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  },
  async removeItem(key: string) {
    this.map.delete(key);
  },
};

mock.module('@react-native-async-storage/async-storage', {
  defaultExport: memoryStorage,
});

mock.module('react-native', {
  namedExports: {
    Platform: {
      OS: 'web',
      select(spec: Record<string, unknown>) {
        return spec.web ?? spec.default;
      },
    },
  },
});

mock.module('expo-local-authentication', {
  namedExports: {
    hasHardwareAsync: async () => false,
    isEnrolledAsync: async () => false,
    supportedAuthenticationTypesAsync: async () => [],
    authenticateAsync: async () => ({ success: false }),
    AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
  },
});

mock.module('expo-linking', {
  namedExports: {
    createURL: (path: string) => `reckoner:///${path.replace(/^\//, '')}`,
    parse: (url: string) => ({ path: url, queryParams: {} }),
    addEventListener: () => ({ remove() {} }),
    getInitialURL: async () => null,
    openURL: async () => {},
  },
});

mock.module('expo-web-browser', {
  namedExports: {
    maybeCompleteAuthSession: () => {},
    openAuthSessionAsync: async () => ({ type: 'cancel' }),
    warmUpAsync: async () => {},
    coolDownAsync: async () => {},
  },
});

type AppContainer = import('../src/di/container').AppContainer;

let getContainer: () => AppContainer;
let resetContainerForTests: () => void;

const savedEnv: Partial<Record<EnvKey, string | undefined>> = {};

function snapshotEnv() {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function clearAppEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

function setSupabaseEnv() {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder';
}

function setPowerSyncUrl() {
  process.env.EXPO_PUBLIC_POWERSYNC_URL = 'https://powersync.example.com';
}

describe('DI container wiring', () => {
  before(async () => {
    ({ getContainer, resetContainerForTests } = await import('../src/di/container'));
  });

  beforeEach(() => {
    snapshotEnv();
    clearAppEnv();
    resetContainerForTests();
  });

  afterEach(() => {
    resetContainerForTests();
    restoreEnv();
  });

  it('returns the same singleton until resetContainerForTests clears it', () => {
    const first = getContainer();
    const second = getContainer();
    assert.equal(first, second);

    resetContainerForTests();
    const third = getContainer();
    assert.notEqual(first, third);
  });

  it('uses memory process/run adapters when Supabase env is absent', async () => {
    const container = getContainer();
    assert.equal(container.supabaseConfigured, false);
    assert.equal(container.powerSyncConfigured, false);

    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'Memory path',
    });
    assert.ok(process.id);
    assert.equal(await container.runs.getInProgressRun(process.id), null);
  });

  it('wires early-access signup through memory when no submit URL is set', async () => {
    delete process.env.EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL;
    const container = getContainer();
    const record = await container.earlyAccess.submit({
      email: 'beta@example.com',
      primaryHobby: 'photography',
      recurringChecklist: 'Camera bag pack-out',
      attribution: {
        source: 'unknown',
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        utmContent: null,
      },
    });
    assert.equal(record.email, 'beta@example.com');
    assert.equal((await container.earlyAccess.list()).length, 1);
  });

  it('wires analytics as a no-op by default (no network or credentials)', async () => {
    delete process.env.EXPO_PUBLIC_ANALYTICS_CONSOLE;
    const container = getContainer();
    await container.analytics.track('process_created', {
      event_version: 1,
      surface: 'app',
      user_id: 'user_1',
      process_id: 'proc_1',
      is_first_process: true,
      source: 'blank',
    });
    await container.analytics.identify('user_1');
    assert.equal(container.activationLedger.claimFirst('user_1', 'sign_in'), true);
    assert.equal(container.activationLedger.claimFirst('user_1', 'sign_in'), false);
  });

  it('wires growth attribution handoff store (device-local, no vendor)', async () => {
    memoryStorage.map.clear();
    const container = getContainer();
    await container.growthAttribution.save({
      channel: 'reddit',
      utmSource: 'reddit',
      utmMedium: 'community',
      utmCampaign: 'bike',
      utmContent: 'unknown',
      hobbyWedge: 'cycling',
      anonymousId: 'anon_di',
      capturedAt: '2026-12-04T12:00:00.000Z',
    });
    const loaded = await container.growthAttribution.load();
    assert.equal(loaded?.channel, 'reddit');
    assert.equal(loaded?.hobbyWedge, 'cycling');
    await container.growthAttribution.clear();
    assert.equal(await container.growthAttribution.load(), null);
  });

  it('wires sharedTemplate memory snapshots for public pages', async () => {
    const container = getContainer();
    // Official launch niches are seeded in DI (reckoner-8dw.16).
    const loaded = await container.sharedTemplate.getBySlug(
      'photography',
      'camera-bag-pack-out',
    );
    assert.ok(loaded);
    assert.equal(loaded.title, 'Camera bag pack-out');
    assert.equal(loaded.attributionName, 'Reckoner');
    assert.equal(JSON.stringify(loaded).includes('publisherUserId'), false);

    const bike = await container.sharedTemplate.getBySlug('cycling', 'bike-tune-up');
    assert.equal(bike?.attributionName, 'Reckoner');
    const printer = await container.sharedTemplate.getBySlug(
      '3d_printing',
      'printer-maintenance',
    );
    assert.equal(printer?.title, '3D printer maintenance');
  });

  it('wires sharedTemplate memory adapter for publish confirmation', async () => {
    const container = getContainer();
    const session = await container.auth.signInWithPassword('publisher@example.com', 'secret');
    const process = await container.processes.createProcess({
      ownerId: session.user.id,
      title: 'Publish wiring',
      notes: 'Confirm DI snapshot path',
    });
    await container.processes.createStep({
      processId: process.id,
      body: 'Do the thing',
      notes: 'Tip',
      url: 'https://example.com/tip',
    });

    const published = await container.sharedTemplate.publishFromProcess(process.id, {
      category: 'other',
      slug: 'publish-wiring',
      attributionName: 'Publisher',
      publisherUserId: session.user.id,
    });
    assert.equal(published.slug, 'publish-wiring');
    assert.equal(
      (await container.sharedTemplate.getBySourceProcess(process.id, session.user.id))?.id,
      published.id,
    );
    await container.sharedTemplate.unpublish(published.id);
    assert.equal(await container.sharedTemplate.getBySourceProcess(process.id, session.user.id), null);
  });

  it('wires pendingTemplateImport store for opaque auth handoff', async () => {
    memoryStorage.map.clear();
    const container = getContainer();
    await container.pendingTemplateImport.save({
      templateId: 'tmpl_handoff_1',
      category: 'cycling',
      savedAt: '2026-12-04T22:10:00.000Z',
    });
    const loaded = await container.pendingTemplateImport.load();
    assert.equal(loaded?.templateId, 'tmpl_handoff_1');
    assert.equal(loaded?.category, 'cycling');
    assert.equal(JSON.stringify(loaded).includes('title'), false);
    await container.pendingTemplateImport.clear();
    assert.equal(await container.pendingTemplateImport.load(), null);
  });

  it('uses memory process/run adapters when only PowerSync URL is set', async () => {
    setPowerSyncUrl();
    const container = getContainer();
    assert.equal(container.supabaseConfigured, false);
    assert.equal(container.powerSyncConfigured, false);

    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'No supabase',
    });
    assert.ok(process.id);
  });

  it('uses memory process/run adapters when Supabase is set but PowerSync URL is missing', async () => {
    setSupabaseEnv();
    const container = getContainer();
    assert.equal(container.supabaseConfigured, true);
    assert.equal(container.powerSyncConfigured, false);

    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'Supabase without PowerSync',
    });
    assert.ok(process.id);
  });

  it('selects PowerSync process/run adapters only when Supabase and PowerSync URL are both set', async () => {
    setSupabaseEnv();
    setPowerSyncUrl();
    const container = getContainer();
    assert.equal(container.supabaseConfigured, true);
    assert.equal(container.powerSyncConfigured, true);

    // Node has no .native/.web PowerSync opener — calling the adapter proves
    // the sync library was wired (memory would succeed here).
    await assert.rejects(
      () => container.processes.createProcess({ ownerId: 'user_1', title: 'Sync' }),
      /platform-specific module/,
    );
  });

  it('keeps the app-facing media port on memory even when Supabase is configured', async () => {
    setSupabaseEnv();
    const container = getContainer();
    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'Media stays local',
    });

    // Memory accepts an opaque local path; the online Storage adapter would
    // try to fetch it and fail in Node.
    const asset = await container.media.attachImage({
      processId: process.id,
      storagePath: 'local://opaque-path',
      position: 'V',
    });
    assert.equal(asset.storagePath, 'local://opaque-path');
    assert.equal((await container.media.listForProcess(process.id)).length, 1);
  });

  it('drains the upload queue through memory media when Supabase is not configured', async () => {
    const container = getContainer();
    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'Queue memory drain',
    });

    await container.mediaUploadQueue.enqueue({
      processId: process.id,
      storagePath: 'local://queued',
      position: 'V',
    });
    const result = await container.mediaUploadQueue.drain();
    assert.deepEqual(result, { uploaded: 1, failed: 0, deferred: 0 });
    assert.equal((await container.mediaUploadQueue.listPending()).length, 0);
    assert.equal((await container.media.listForProcess(process.id)).length, 1);
  });

  it('drains the upload queue through online Storage+row media when Supabase is configured', async () => {
    setSupabaseEnv();
    const container = getContainer();
    const process = await container.processes.createProcess({
      ownerId: 'user_1',
      title: 'Queue online drain',
    });

    await container.mediaUploadQueue.enqueue({
      processId: process.id,
      storagePath: 'local://missing-file',
      position: 'V',
    });
    // Online adapter reads the local file then uploads — fails without a real file/Storage.
    const result = await container.mediaUploadQueue.drain();
    assert.equal(result.uploaded, 0);
    assert.equal(result.failed, 1);
    assert.equal((await container.mediaUploadQueue.listPending()).length, 1);
    // App-facing media port did not receive the row (drain targeted online media).
    assert.equal((await container.media.listForProcess(process.id)).length, 0);
  });

  it('sign-out wipes the local library and the upload queue', async () => {
    const container = getContainer();
    const session = await container.auth.signInWithPassword('ada@example.com', 'secret');
    const process = await container.processes.createProcess({
      ownerId: session.user.id,
      title: 'Wipe on sign-out',
    });
    await container.mediaUploadQueue.enqueue({
      processId: process.id,
      storagePath: 'local://pending',
      position: 'V',
    });
    assert.equal((await container.mediaUploadQueue.listPending()).length, 1);

    await container.auth.signOut();

    assert.equal(await container.auth.getSession(), null);
    assert.equal(await container.processes.getProcess(process.id), null);
    assert.deepEqual(await container.processes.listProcesses(session.user.id), []);
    assert.equal((await container.mediaUploadQueue.listPending()).length, 0);
  });

  it('account delete wipes the local library and the upload queue', async () => {
    const container = getContainer();
    const session = await container.auth.signInWithPassword('ada@example.com', 'secret');
    const process = await container.processes.createProcess({
      ownerId: session.user.id,
      title: 'Wipe on delete',
    });
    await container.mediaUploadQueue.enqueue({
      processId: process.id,
      storagePath: 'local://pending',
      position: 'V',
    });

    await container.account.deleteAccount();

    assert.equal(await container.auth.getSession(), null);
    assert.equal(await container.processes.getProcess(process.id), null);
    assert.deepEqual(await container.processes.listProcesses(session.user.id), []);
    assert.equal((await container.mediaUploadQueue.listPending()).length, 0);
  });
});
