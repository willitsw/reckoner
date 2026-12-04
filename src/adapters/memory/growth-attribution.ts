import type {
  GrowthAttributionPort,
  GrowthAttributionSnapshot,
} from '@/src/ports/growth-attribution';

export type MemoryGrowthAttributionStore = GrowthAttributionPort & {
  readonly snapshot: GrowthAttributionSnapshot | null;
};

/** In-memory attribution handoff store for behavioral tests. */
export function createMemoryGrowthAttributionStore(): MemoryGrowthAttributionStore {
  let snapshot: GrowthAttributionSnapshot | null = null;

  return {
    get snapshot() {
      return snapshot;
    },
    async save(next: GrowthAttributionSnapshot) {
      snapshot = { ...next };
    },
    async load() {
      return snapshot ? { ...snapshot } : null;
    },
    async clear() {
      snapshot = null;
    },
  };
}
