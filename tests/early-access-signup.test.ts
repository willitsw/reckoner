import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { createMemoryEarlyAccessSignupAdapter } from '../src/adapters/memory/early-access-signup';
import {
  normalizeEarlyAccessAttribution,
  parseEarlyAccessSignupBody,
} from '../src/domain/early-access';
import type { EarlyAccessSignupPort } from '../src/ports/early-access-signup';
import { createJsonlEarlyAccessSignupAdapter } from '../scripts/lib/early-access-jsonl';

describe('EarlyAccessSignupPort submission storage', () => {
  it('stores email, hobby, checklist, and attribution on submit', async () => {
    const store: EarlyAccessSignupPort = createMemoryEarlyAccessSignupAdapter();

    const record = await store.submit({
      email: 'rider@example.com',
      primaryHobby: 'cycling',
      recurringChecklist: 'Pre-ride bike check',
      attribution: {
        source: 'reddit',
        utmSource: 'reddit',
        utmMedium: 'community',
        utmCampaign: 'bike-tuneup',
        utmContent: null,
      },
    });

    assert.equal(record.email, 'rider@example.com');
    assert.equal(record.primaryHobby, 'cycling');
    assert.equal(record.recurringChecklist, 'Pre-ride bike check');
    assert.equal(record.attribution.source, 'reddit');
    assert.equal(record.attribution.utmSource, 'reddit');
    assert.ok(record.id);
    assert.ok(record.createdAt);

    const listed = await store.list();
    assert.equal(listed.length, 1);
    assert.deepEqual(listed[0], record);
  });

  it('persists submissions to a JSONL file for the in-repo API', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'reckoner-early-access-'));
    const filePath = join(dir, 'signups.jsonl');
    try {
      const store = createJsonlEarlyAccessSignupAdapter({ filePath });

      const first = await store.submit({
        email: 'photo@example.com',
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
      const second = await store.submit({
        email: 'print@example.com',
        primaryHobby: '3d-printing',
        recurringChecklist: 'Printer maintenance',
        attribution: {
          source: 'newsletter',
          utmSource: 'newsletter',
          utmMedium: 'email',
          utmCampaign: null,
          utmContent: 'launch',
        },
      });

      const listed = await store.list();
      assert.equal(listed.length, 2);
      assert.deepEqual(listed[0], first);
      assert.deepEqual(listed[1], second);

      const raw = await readFile(filePath, 'utf8');
      const lines = raw.trim().split('\n');
      assert.equal(lines.length, 2);
      assert.equal(JSON.parse(lines[0]!).email, 'photo@example.com');
      assert.equal(JSON.parse(lines[1]!).attribution.source, 'newsletter');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('early-access request parsing', () => {
  it('normalizes missing attribution to unknown', () => {
    assert.deepEqual(normalizeEarlyAccessAttribution({}), {
      source: 'unknown',
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
    });
  });

  it('prefers source query, then utm_source, for attribution.source', () => {
    assert.equal(
      normalizeEarlyAccessAttribution({
        source: 'discord',
        utm_source: 'reddit',
      }).source,
      'discord',
    );
    assert.equal(
      normalizeEarlyAccessAttribution({
        utm_source: 'reddit',
        utm_medium: 'social',
        utm_campaign: 'launch',
        utm_content: 'post-a',
      }).source,
      'reddit',
    );
  });

  it('rejects incomplete signup bodies', () => {
    assert.throws(
      () =>
        parseEarlyAccessSignupBody({
          email: ' ',
          primaryHobby: 'cycling',
          recurringChecklist: 'Tune-up',
        }),
      /email/i,
    );
    assert.throws(
      () =>
        parseEarlyAccessSignupBody({
          email: 'ok@example.com',
          primaryHobby: '',
          recurringChecklist: 'Tune-up',
        }),
      /hobby/i,
    );
    assert.throws(
      () =>
        parseEarlyAccessSignupBody({
          email: 'ok@example.com',
          primaryHobby: 'cycling',
          recurringChecklist: '  ',
        }),
      /checklist/i,
    );
  });

  it('parses a valid body and preserves attribution hook fields', () => {
    const input = parseEarlyAccessSignupBody({
      email: ' maker@example.com ',
      primaryHobby: '3d-printing',
      recurringChecklist: 'Calibration checklist',
      attribution: {
        source: 'show-hn',
        utmSource: 'hackernews',
        utmMedium: 'referral',
        utmCampaign: 'show',
        utmContent: null,
      },
    });

    assert.equal(input.email, 'maker@example.com');
    assert.equal(input.primaryHobby, '3d-printing');
    assert.equal(input.recurringChecklist, 'Calibration checklist');
    assert.equal(input.attribution.source, 'show-hn');
    assert.equal(input.attribution.utmSource, 'hackernews');
  });
});
