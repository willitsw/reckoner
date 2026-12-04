import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { INCLUDE_DEPTH_LIMIT, assertLiveInclude } from '../src/domain/include';
import { rankBetween } from '../src/domain/rank';
import { normalizeUrl } from '../src/domain/url';
import { registerProcessRepositoryContract } from './contracts/process-contract';

registerProcessRepositoryContract('memory', () => createMemoryProcessRepository());

describe('include guard', () => {
  it('rejects a chain that would exceed the safety depth', () => {
    const owner = 'user_1';
    const edges = Array.from({ length: INCLUDE_DEPTH_LIMIT }, (_, index) => ({
      processId: `p${index}`,
      childProcessId: `p${index + 1}`,
    }));

    assert.throws(
      () =>
        assertLiveInclude({
          parentId: 'root',
          childId: 'p0',
          parentOwnerId: owner,
          child: { ownerId: owner, deletedAt: null },
          edges,
        }),
      /deep/,
    );
  });
});

describe('step order keys', () => {
  it('places a key strictly between bounds, including after a jitter suffix', () => {
    const first = rankBetween(null, null, '');
    const second = rankBetween(first, null, 'k');
    const between = rankBetween(first, second, 'z');

    assert.ok(first < second);
    assert.ok(first < between && between < second);
  });
});

describe('normalizeUrl', () => {
  it('returns null for null, undefined, and blank or whitespace-only input', () => {
    assert.equal(normalizeUrl(null), null);
    assert.equal(normalizeUrl(undefined), null);
    assert.equal(normalizeUrl(''), null);
    assert.equal(normalizeUrl('   '), null);
  });

  it('trims surrounding whitespace on valid http(s) links', () => {
    assert.equal(normalizeUrl('  https://example.com/path  '), 'https://example.com/path');
    assert.equal(normalizeUrl('\thttp://example.com\n'), 'http://example.com');
  });

  it('rejects non-URL strings and non-http schemes with the same user-facing message', () => {
    const message = 'Link must start with http:// or https://.';
    assert.throws(() => normalizeUrl('not a url'), { message });
    assert.throws(() => normalizeUrl('ftp://files.example'), { message });
    assert.throws(() => normalizeUrl('mailto:hi@example.com'), { message });
  });
});
