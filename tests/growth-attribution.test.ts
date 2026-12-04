import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAnalyticsAdapter } from '../src/adapters/memory/analytics';
import { createMemoryEarlyAccessSignupAdapter } from '../src/adapters/memory/early-access-signup';
import { createMemoryGrowthAttributionStore } from '../src/adapters/memory/growth-attribution';
import {
  buildLandingSignupAnalyticsProperties,
  groupSignupsByChannelAndHobby,
  mapHobbyWedge,
  normalizeGrowthAttribution,
  truncateUtmToken,
} from '../src/domain/growth-attribution';
import {
  attachStoredGrowthAttribution,
  submitEarlyAccessWithAttribution,
} from '../src/modules/analytics/growth-attribution';
import type { EarlyAccessSignupRecord } from '../src/ports/early-access-signup';

describe('growth attribution parsing (METRICS-004)', () => {
  it('maps missing UTM and hobby to explicit unknown (never throws)', () => {
    const attribution = normalizeGrowthAttribution({});
    assert.deepEqual(attribution, {
      channel: 'unknown',
      utmSource: 'unknown',
      utmMedium: 'unknown',
      utmCampaign: 'unknown',
      utmContent: 'unknown',
    });
    assert.equal(mapHobbyWedge(undefined), 'unknown');
    assert.equal(mapHobbyWedge(''), 'unknown');
    assert.equal(mapHobbyWedge('not-a-real-hobby'), 'unknown');
  });

  it('parses utm_* params, prefers explicit source for channel, truncates tokens', () => {
    const long = `x${'y'.repeat(80)}`;
    const attribution = normalizeGrowthAttribution({
      source: 'discord',
      utm_source: 'reddit',
      utm_medium: 'social',
      utm_campaign: 'bike-launch',
      utm_content: long,
    });

    assert.equal(attribution.channel, 'discord');
    assert.equal(attribution.utmSource, 'reddit');
    assert.equal(attribution.utmMedium, 'social');
    assert.equal(attribution.utmCampaign, 'bike-launch');
    assert.equal(attribution.utmContent, truncateUtmToken(long));
    assert.equal(attribution.utmContent.length, 64);

    assert.equal(
      normalizeGrowthAttribution({ utm_source: 'newsletter' }).channel,
      'newsletter',
    );
  });

  it('maps structured hobbies to taxonomy hobby_wedge enums', () => {
    assert.equal(mapHobbyWedge('photography'), 'photography');
    assert.equal(mapHobbyWedge('cycling'), 'cycling');
    assert.equal(mapHobbyWedge('3d-printing'), '3d_printing');
    assert.equal(mapHobbyWedge('other'), 'other');
  });

  it('builds privacy-conscious analytics props without free-text or email', () => {
    const props = buildLandingSignupAnalyticsProperties({
      attribution: normalizeGrowthAttribution({
        utm_source: 'reddit',
        utm_medium: 'community',
        utm_campaign: 'tuneup',
        utm_content: 'post-a',
      }),
      primaryHobby: 'cycling',
      anonymousId: 'anon_abc',
      occurredAt: '2026-12-04T12:00:00.000Z',
    });

    assert.equal(props.event_version, 1);
    assert.equal(props.surface, 'landing');
    assert.equal(props.anonymous_id, 'anon_abc');
    assert.equal(props.user_id, null);
    assert.equal(props.hobby_wedge, 'cycling');
    assert.equal(props.channel, 'reddit');
    assert.equal(props.utm_source, 'reddit');
    assert.equal(props.utm_medium, 'community');
    assert.equal(props.utm_campaign, 'tuneup');
    assert.equal(props.utm_content, 'post-a');
    assert.equal(props.occurred_at, '2026-12-04T12:00:00.000Z');
    assert.equal('email' in props, false);
    assert.equal('recurringChecklist' in props, false);
  });
});

describe('growth attribution storage and signup grouping', () => {
  it('stores UTM + hobby on signup and groups by channel and hobby', async () => {
    const store = createMemoryEarlyAccessSignupAdapter();

    await store.submit({
      email: 'a@example.com',
      primaryHobby: 'cycling',
      recurringChecklist: 'Pre-ride check',
      attribution: {
        source: 'reddit',
        utmSource: 'reddit',
        utmMedium: 'community',
        utmCampaign: 'bike',
        utmContent: null,
      },
    });
    await store.submit({
      email: 'b@example.com',
      primaryHobby: 'cycling',
      recurringChecklist: 'Another ride check',
      attribution: {
        source: 'reddit',
        utmSource: 'reddit',
        utmMedium: 'community',
        utmCampaign: 'bike',
        utmContent: null,
      },
    });
    await store.submit({
      email: 'c@example.com',
      primaryHobby: 'photography',
      recurringChecklist: 'Bag pack',
      attribution: {
        source: 'unknown',
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        utmContent: null,
      },
    });

    const listed = await store.list();
    const groups = groupSignupsByChannelAndHobby(listed);

    assert.deepEqual(
      groups.sort((a, b) => `${a.channel}:${a.hobby}`.localeCompare(`${b.channel}:${b.hobby}`)),
      [
        { channel: 'reddit', hobby: 'cycling', count: 2 },
        { channel: 'unknown', hobby: 'photography', count: 1 },
      ],
    );
  });

  it('persists attribution for landing→app handoff and attaches via identify', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const attributionStore = createMemoryGrowthAttributionStore();
    const snapshot = {
      channel: 'newsletter',
      utmSource: 'newsletter',
      utmMedium: 'email',
      utmCampaign: 'launch',
      utmContent: 'unknown',
      hobbyWedge: 'photography',
      anonymousId: 'anon_handoff',
      capturedAt: '2026-12-04T12:00:00.000Z',
    };

    await attributionStore.save(snapshot);
    assert.deepEqual(await attributionStore.load(), snapshot);

    await attachStoredGrowthAttribution(analytics, attributionStore, 'user_42');

    assert.equal(analytics.identifies.length, 1);
    assert.equal(analytics.identifies[0]?.userId, 'user_42');
    assert.equal(analytics.identifies[0]?.traits?.channel, 'newsletter');
    assert.equal(analytics.identifies[0]?.traits?.hobby_wedge, 'photography');
    assert.equal(analytics.identifies[0]?.traits?.utm_source, 'newsletter');
    assert.equal(analytics.identifies[0]?.traits?.anonymous_id, 'anon_handoff');

    // Missing store → no error, no identify
    analytics.clear();
    await attributionStore.clear();
    await attachStoredGrowthAttribution(analytics, attributionStore, 'user_42');
    assert.equal(analytics.identifies.length, 0);
  });
});

describe('early-access signup instrumentation with attribution', () => {
  it('tracks submit/completed with unknown fallback and stores handoff snapshot', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const earlyAccess = createMemoryEarlyAccessSignupAdapter();
    const attributionStore = createMemoryGrowthAttributionStore();

    const record = await submitEarlyAccessWithAttribution({
      earlyAccess,
      analytics,
      attributionStore,
      input: {
        email: 'maker@example.com',
        primaryHobby: '3d-printing',
        recurringChecklist: 'Printer maintenance',
        attribution: {
          source: 'unknown',
          utmSource: null,
          utmMedium: null,
          utmCampaign: null,
          utmContent: null,
        },
      },
      anonymousId: 'anon_landing',
      now: () => new Date('2026-12-04T15:00:00.000Z'),
    });

    assert.equal(record.primaryHobby, '3d-printing');
    assert.equal(record.attribution.source, 'unknown');

    assert.equal(analytics.events.length, 2);
    assert.equal(analytics.events[0]?.name, 'landing_signup_submitted');
    assert.equal(analytics.events[1]?.name, 'landing_signup_completed');
    for (const event of analytics.events) {
      assert.equal(event.properties.hobby_wedge, '3d_printing');
      assert.equal(event.properties.channel, 'unknown');
      assert.equal(event.properties.utm_source, 'unknown');
      assert.equal(event.properties.utm_medium, 'unknown');
      assert.equal(event.properties.utm_campaign, 'unknown');
      assert.equal(event.properties.utm_content, 'unknown');
      assert.equal(event.properties.anonymous_id, 'anon_landing');
      assert.equal(event.properties.surface, 'landing');
      assert.equal('email' in event.properties, false);
      assert.equal('recurringChecklist' in event.properties, false);
    }

    const saved = await attributionStore.load();
    assert.ok(saved);
    assert.equal(saved.hobbyWedge, '3d_printing');
    assert.equal(saved.channel, 'unknown');
    assert.equal(saved.anonymousId, 'anon_landing');
  });

  it('still completes signup storage when analytics tracking fails', async () => {
    const earlyAccess = createMemoryEarlyAccessSignupAdapter();
    const attributionStore = createMemoryGrowthAttributionStore();
    const analytics = {
      async track() {
        throw new Error('analytics offline');
      },
      async identify() {
        throw new Error('analytics offline');
      },
    };

    const record = await submitEarlyAccessWithAttribution({
      earlyAccess,
      analytics,
      attributionStore,
      input: {
        email: 'ok@example.com',
        primaryHobby: 'photography',
        recurringChecklist: 'Bag bag',
        attribution: {
          source: 'show-hn',
          utmSource: 'hackernews',
          utmMedium: 'referral',
          utmCampaign: 'show',
          utmContent: null,
        },
      },
      anonymousId: 'anon_resilient',
    });

    assert.equal(record.email, 'ok@example.com');
    assert.equal((await earlyAccess.list()).length, 1);
    const saved = await attributionStore.load();
    assert.equal(saved?.channel, 'show-hn');
    assert.equal(saved?.utmSource, 'hackernews');
  });

  it('keeps typed records groupable after instrumented submit', async () => {
    const analytics = createMemoryAnalyticsAdapter();
    const earlyAccess = createMemoryEarlyAccessSignupAdapter();
    const attributionStore = createMemoryGrowthAttributionStore();

    await submitEarlyAccessWithAttribution({
      earlyAccess,
      analytics,
      attributionStore,
      input: {
        email: 'one@example.com',
        primaryHobby: 'cycling',
        recurringChecklist: 'Tune-up',
        attribution: {
          source: 'discord',
          utmSource: 'discord',
          utmMedium: 'community',
          utmCampaign: null,
          utmContent: null,
        },
      },
      anonymousId: 'anon_1',
    });

    const records: EarlyAccessSignupRecord[] = await earlyAccess.list();
    assert.deepEqual(groupSignupsByChannelAndHobby(records), [
      { channel: 'discord', hobby: 'cycling', count: 1 },
    ]);
  });
});
