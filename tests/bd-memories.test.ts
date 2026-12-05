import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  extractReckonerIds,
  findStaleMemoryHits,
  parseMemoriesJson,
} from '../scripts/lib/bd-memories';

describe('bd memory classifiers', () => {
  it('extracts unique reckoner-* ids including dotted children', () => {
    const ids = extractReckonerIds(
      'See reckoner-jt4 and reckoner-jt4.4; also Reckoner-C25 and reckoner-jt4 again.',
    );
    assert.deepEqual(ids, ['reckoner-jt4', 'reckoner-jt4.4', 'reckoner-c25']);
  });

  it('finds memories that name closed beads', () => {
    const hits = findStaleMemoryHits(
      [
        { key: 'active', content: 'Use bd ready under reckoner-jt4.' },
        { key: 'stale', content: 'Active images trial: reckoner-c25.' },
      ],
      new Set(['reckoner-c25']),
    );
    assert.deepEqual(hits, [{ key: 'stale', id: 'reckoner-c25' }]);
  });

  it('parses bd memories --json map, skipping schema_version', () => {
    const entries = parseMemoriesJson({
      schema_version: 1,
      'tdd-is-the-default': 'TDD is the default.',
      unused: 42,
    });
    assert.deepEqual(entries, [{ key: 'tdd-is-the-default', content: 'TDD is the default.' }]);
  });
});
