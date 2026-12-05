/**
 * Pure helpers for advisory stale-bd-memory checks.
 * Extracts reckoner-* issue ids from memory text and classifies them.
 */

const ISSUE_ID = /\breckoner-[a-z0-9]+(?:\.[0-9]+)?\b/gi;

export type MemoryEntry = { key: string; content: string };

export type ClosedIdHit = {
  key: string;
  id: string;
};

/** Unique reckoner-* ids mentioned in content, lowercased. */
export function extractReckonerIds(content: string): string[] {
  const found = content.match(ISSUE_ID) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of found) {
    const id = raw.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Return memory keys that mention a closed issue id.
 * `closedIds` should be lowercased issue ids.
 */
export function findStaleMemoryHits(
  memories: MemoryEntry[],
  closedIds: ReadonlySet<string>,
): ClosedIdHit[] {
  const hits: ClosedIdHit[] = [];
  for (const memory of memories) {
    for (const id of extractReckonerIds(memory.content)) {
      if (closedIds.has(id)) {
        hits.push({ key: memory.key, id });
      }
    }
  }
  return hits;
}

/** Parse `bd memories --json` object map into MemoryEntry[]. */
export function parseMemoriesJson(raw: unknown): MemoryEntry[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const out: MemoryEntry[] = [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key === 'schema_version') continue;
    if (typeof value !== 'string') continue;
    out.push({ key, content: value });
  }
  return out;
}
