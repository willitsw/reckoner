#!/usr/bin/env tsx
/**
 * Advisory: warn when bd memories mention closed reckoner-* issue ids.
 * Needs a local `bd` + Dolt DB; not wired into CI.
 *
 * Usage: npm run memories:check
 * Exit 0 always (advisory); prints stale hits to stderr when found.
 */
import { execFileSync } from 'node:child_process';

import {
  findStaleMemoryHits,
  parseMemoriesJson,
} from './lib/bd-memories';

function runBdJson(args: string[]): unknown {
  const out = execFileSync('bd', [...args, '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // bd may print warnings on stdout before JSON; take the first JSON value.
  const startObj = out.indexOf('{');
  const startArr = out.indexOf('[');
  const start =
    startObj < 0 ? startArr : startArr < 0 ? startObj : Math.min(startObj, startArr);
  if (start < 0) throw new Error(`bd ${args.join(' ')}: no JSON in output`);
  return JSON.parse(out.slice(start));
}

function closedIdsFromList(raw: unknown): Set<string> {
  const set = new Set<string>();
  const rows = Array.isArray(raw) ? raw : [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = (row as { id?: unknown }).id;
    if (typeof id === 'string' && id.toLowerCase().startsWith('reckoner-')) {
      set.add(id.toLowerCase());
    }
  }
  return set;
}

function main(): void {
  let memoriesRaw: unknown;
  let closedRaw: unknown;
  try {
    memoriesRaw = runBdJson(['memories']);
    closedRaw = runBdJson(['list', '--status=closed', '--limit=0']);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`memories:check skipped (bd unavailable): ${message}`);
    process.exit(0);
  }

  const memories = parseMemoriesJson(memoriesRaw);
  const closed = closedIdsFromList(closedRaw);
  const hits = findStaleMemoryHits(memories, closed);

  if (hits.length === 0) {
    console.log('memories:check ok');
    return;
  }

  console.error('memories:check: memories mention closed beads:');
  for (const hit of hits) {
    console.error(`  ${hit.key} → ${hit.id}`);
  }
  console.error('Prune with: bd forget <key>  (or rewrite with bd remember --key)');
}

main();
