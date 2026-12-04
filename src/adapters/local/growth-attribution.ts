import type {
  GrowthAttributionPort,
  GrowthAttributionSnapshot,
} from '@/src/ports/growth-attribution';

const STORAGE_KEY = 'reckoner.growth-attribution';

/** Narrow storage surface (injectable so Node tests never load AsyncStorage). */
export type GrowthAttributionStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type LocalGrowthAttributionOptions = {
  storage?: GrowthAttributionStorage;
};

function defaultStorage(): GrowthAttributionStorage {
  // Lazy require so Node tests that inject `storage` never load the native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('@react-native-async-storage/async-storage') as
    | GrowthAttributionStorage
    | { default: GrowthAttributionStorage };
  // mock.module defaultExport may surface as `.default` or as the module itself.
  return 'default' in mod && mod.default ? mod.default : (mod as GrowthAttributionStorage);
}

function asSnapshot(value: unknown): GrowthAttributionSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const required = [
    'channel',
    'utmSource',
    'utmMedium',
    'utmCampaign',
    'utmContent',
    'hobbyWedge',
    'anonymousId',
    'capturedAt',
  ] as const;
  for (const key of required) {
    if (typeof row[key] !== 'string' || !(row[key] as string).trim()) return null;
  }
  return {
    channel: row.channel as string,
    utmSource: row.utmSource as string,
    utmMedium: row.utmMedium as string,
    utmCampaign: row.utmCampaign as string,
    utmContent: row.utmContent as string,
    hobbyWedge: row.hobbyWedge as string,
    anonymousId: row.anonymousId as string,
    capturedAt: row.capturedAt as string,
  };
}

/**
 * Device-local handoff store. Survives landing → app navigation on the same
 * device/browser. Does not sync across devices (privacy-conscious by design).
 */
export function createLocalGrowthAttributionStore(
  options: LocalGrowthAttributionOptions = {},
): GrowthAttributionPort {
  const storage = options.storage ?? defaultStorage();

  return {
    async save(snapshot: GrowthAttributionSnapshot) {
      await storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    },

    async load() {
      const raw = await storage.getItem(STORAGE_KEY);
      if (!raw) return null;
      try {
        return asSnapshot(JSON.parse(raw));
      } catch {
        return null;
      }
    },

    async clear() {
      await storage.removeItem(STORAGE_KEY);
    },
  };
}
