import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { assertLiveInclude, INCLUDE_DEPTH_LIMIT } from '../src/domain/include';
import { rankBetween } from '../src/domain/rank';
import { normalizeUrl } from '../src/domain/url';
import { positionAfterMove } from '../src/modules/process/order';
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

describe('positionAfterMove', () => {
  type Ordered = { id: string; position: string };

  /** Stable fractional ranks so neighbour comparisons are deterministic. */
  function orderedList(count: number): Ordered[] {
    const steps: Ordered[] = [];
    let previous: string | null = null;
    for (let i = 0; i < count; i += 1) {
      const position = rankBetween(previous, null, '');
      steps.push({ id: `s${i}`, position });
      previous = position;
    }
    return steps;
  }

  function applyMove(steps: Ordered[], stepId: string, toIndex: number): Ordered[] {
    const position = positionAfterMove(steps, stepId, toIndex);
    // Fractional ranks are code-point ordered, not locale strings.
    return steps
      .map((step) => (step.id === stepId ? { ...step, position } : step))
      .sort((a, b) =>
        a.position < b.position ? -1 : a.position > b.position ? 1 : a.id.localeCompare(b.id),
      );
  }

  function assertStrictlyOrdered(steps: Ordered[]) {
    for (let i = 1; i < steps.length; i += 1) {
      assert.ok(
        steps[i - 1]!.position < steps[i]!.position,
        `expected ${steps[i - 1]!.position} < ${steps[i]!.position}`,
      );
    }
  }

  it('moves up by one into a rank strictly between the new neighbours (3-item)', () => {
    const steps = orderedList(3);
    // [s0, s1, s2] → move s2 up by one → [s0, s2, s1]
    const position = positionAfterMove(steps, 's2', 1);
    assert.ok(steps[0]!.position < position);
    assert.ok(position < steps[1]!.position);
  });

  it('moves down by one into a rank strictly between the new neighbours (4-item)', () => {
    const steps = orderedList(4);
    // [s0, s1, s2, s3] → move s0 down by one → [s1, s0, s2, s3]
    const position = positionAfterMove(steps, 's0', 1);
    assert.ok(steps[1]!.position < position);
    assert.ok(position < steps[2]!.position);
  });

  it('moving to index 0 yields a rank below the current first (3- and 4-item)', () => {
    for (const count of [3, 4]) {
      const steps = orderedList(count);
      const lastId = steps[count - 1]!.id;
      const position = positionAfterMove(steps, lastId, 0);
      assert.ok(position < steps[0]!.position, `count=${count}`);
    }
  });

  it('moving to the last index yields a rank above the current last (3- and 4-item)', () => {
    for (const count of [3, 4]) {
      const steps = orderedList(count);
      const firstId = steps[0]!.id;
      const position = positionAfterMove(steps, firstId, count - 1);
      assert.ok(position > steps[count - 1]!.position, `count=${count}`);
    }
  });

  it('clamps toIndex below zero to the start and above the end to the last slot', () => {
    const steps = orderedList(3);
    const below = positionAfterMove(steps, 's2', -20);
    assert.ok(below < steps[0]!.position);

    const above = positionAfterMove(steps, 's0', 99);
    assert.ok(above > steps[2]!.position);
  });

  it('repeated moves keep producing strictly ordered ranks', () => {
    let steps = orderedList(4);
    // Bubble s3 toward the front one slot at a time.
    for (let target = 2; target >= 0; target -= 1) {
      steps = applyMove(steps, 's3', target);
      assertStrictlyOrdered(steps);
      assert.equal(steps[target]!.id, 's3');
    }
    // Then push it back toward the end.
    for (let target = 1; target <= 3; target += 1) {
      steps = applyMove(steps, 's3', target);
      assertStrictlyOrdered(steps);
      assert.equal(steps[target]!.id, 's3');
    }
  });

  it('throws when stepId is unknown', () => {
    const steps = orderedList(3);
    assert.throws(() => positionAfterMove(steps, 'missing', 0), /Step not found/);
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
