import type { GrowthAttributionStorage } from '@/src/adapters/local/growth-attribution';

const ANON_KEY = 'reckoner.anonymous-id';

function newAnonymousId(): string {
  return `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Stable opaque pre-auth id for landing funnel joins. Injectable storage so
 * Node tests never load AsyncStorage.
 */
export async function getOrCreateAnonymousId(
  storage: GrowthAttributionStorage,
): Promise<string> {
  const existing = await storage.getItem(ANON_KEY);
  if (existing && existing.trim()) return existing.trim();
  const id = newAnonymousId();
  await storage.setItem(ANON_KEY, id);
  return id;
}
