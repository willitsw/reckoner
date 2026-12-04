import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAnalyticsAdapter } from '../src/adapters/memory/analytics';
import {
  buildActivationFunnelReport,
  groupLandingSignupsBySourceHobby,
} from '../src/domain/activation-dashboard';

describe('activation dashboard report (METRICS-005)', () => {
  it('groups landing signups by channel and hobby_wedge', () => {
    const events = [
      {
        name: 'landing_signup_completed',
        properties: {
          channel: 'reddit',
          hobby_wedge: 'cycling',
          anonymous_id: 'a1',
        },
      },
      {
        name: 'landing_signup_completed',
        properties: {
          channel: 'reddit',
          hobby_wedge: 'cycling',
          anonymous_id: 'a2',
        },
      },
      {
        name: 'landing_signup_completed',
        properties: {
          channel: 'discord',
          hobby_wedge: 'photography',
          anonymous_id: 'a3',
        },
      },
      {
        name: 'landing_signup_submitted',
        properties: {
          channel: 'reddit',
          hobby_wedge: 'cycling',
          anonymous_id: 'a4',
        },
      },
    ];

    const rows = groupLandingSignupsBySourceHobby(events);
    assert.deepEqual(rows, [
      { channel: 'discord', hobbyWedge: 'photography', count: 1 },
      { channel: 'reddit', hobbyWedge: 'cycling', count: 2 },
    ]);

    const filtered = groupLandingSignupsBySourceHobby(events, {
      hobbyWedge: 'cycling',
      channel: 'reddit',
    });
    assert.deepEqual(filtered, [
      { channel: 'reddit', hobbyWedge: 'cycling', count: 2 },
    ]);
  });

  it('computes funnel rates and filters by hobby wedge / channel', async () => {
    const analytics = createMemoryAnalyticsAdapter();

    // Reddit / cycling signup → activated user
    await analytics.track('landing_signup_completed', {
      channel: 'reddit',
      hobby_wedge: 'cycling',
      anonymous_id: 'anon_cycle',
    });
    await analytics.identify('user_cycle', {
      channel: 'reddit',
      hobby_wedge: 'cycling',
      anonymous_id: 'anon_cycle',
    });
    await analytics.track('process_created', { user_id: 'user_cycle', process_id: 'p1' });
    await analytics.track('run_opened', { user_id: 'user_cycle', run_id: 'r1' });
    await analytics.track('run_completed', { user_id: 'user_cycle', run_id: 'r1' });
    await analytics.track('run_started_again', { user_id: 'user_cycle', run_id: 'r2' });
    await analytics.track('process_included', {
      user_id: 'user_cycle',
      parent_process_id: 'p1',
      child_process_id: 'p2',
    });

    // Discord / photography signup — no activation
    await analytics.track('landing_signup_completed', {
      channel: 'discord',
      hobby_wedge: 'photography',
      anonymous_id: 'anon_photo',
    });
    await analytics.identify('user_photo', {
      channel: 'discord',
      hobby_wedge: 'photography',
      anonymous_id: 'anon_photo',
    });

    // Extra include event for same cycling user
    await analytics.track('process_included', {
      user_id: 'user_cycle',
      parent_process_id: 'p1',
      child_process_id: 'p3',
    });

    const all = buildActivationFunnelReport(analytics.events, analytics.identifies);
    assert.equal(all.signupCount, 2);
    assert.equal(all.processCreatedUsers, 1);
    assert.equal(all.runOpenedUsers, 1);
    assert.equal(all.runCompletedUsers, 1);
    assert.equal(all.repeatedRunUsers, 1);
    assert.equal(all.nestedIncludeUsers, 1);
    assert.equal(all.nestedIncludeEvents, 2);
    assert.equal(all.activatedFromSignupUsers, 1);
    assert.equal(all.signupToProcessCreatedRate, 0.5);
    assert.equal(all.processCreatedToRunOpenedRate, 1);
    assert.equal(all.runOpenedToRunCompletedRate, 1);

    const cycling = buildActivationFunnelReport(analytics.events, analytics.identifies, {
      hobbyWedge: 'cycling',
    });
    assert.equal(cycling.signupCount, 1);
    assert.equal(cycling.processCreatedUsers, 1);
    assert.equal(cycling.signupToProcessCreatedRate, 1);
    assert.equal(cycling.activatedFromSignupUsers, 1);

    const discord = buildActivationFunnelReport(analytics.events, analytics.identifies, {
      channel: 'discord',
    });
    assert.equal(discord.signupCount, 1);
    assert.equal(discord.processCreatedUsers, 0);
    assert.equal(discord.signupToProcessCreatedRate, 0);
    assert.equal(discord.activatedFromSignupUsers, 0);
    assert.equal(discord.processCreatedToRunOpenedRate, null);
  });

  it('falls back to cohort rate when anonymous_id joins are unavailable', () => {
    const report = buildActivationFunnelReport(
      [
        {
          name: 'landing_signup_completed',
          properties: { channel: 'newsletter', hobby_wedge: 'makers' },
        },
        {
          name: 'landing_signup_completed',
          properties: { channel: 'newsletter', hobby_wedge: 'makers' },
        },
        {
          name: 'process_created',
          properties: { user_id: 'u1' },
        },
      ],
      [
        {
          userId: 'u1',
          traits: { channel: 'newsletter', hobby_wedge: 'makers' },
        },
      ],
      { channel: 'newsletter', hobbyWedge: 'makers' },
    );

    assert.equal(report.activatedFromSignupUsers, 0);
    assert.equal(report.signupCount, 2);
    assert.equal(report.processCreatedUsers, 1);
    assert.equal(report.signupToProcessCreatedRate, 0.5);
  });

  it('treats missing attribution as unknown and never throws on empty input', () => {
    const empty = buildActivationFunnelReport([]);
    assert.equal(empty.signupCount, 0);
    assert.equal(empty.signupToProcessCreatedRate, null);
    assert.equal(empty.filter.hobbyWedge, 'all');
    assert.equal(empty.filter.channel, 'all');

    const unknown = buildActivationFunnelReport(
      [
        {
          name: 'landing_signup_completed',
          properties: {},
        },
        {
          name: 'process_created',
          properties: { user_id: 'orphan' },
        },
      ],
      [],
      { hobbyWedge: 'unknown', channel: 'unknown' },
    );
    assert.equal(unknown.signupCount, 1);
    assert.equal(unknown.processCreatedUsers, 1);
  });
});
