import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createConsoleAnalyticsAdapter,
  createMemoryAnalyticsAdapter,
  createNoOpAnalyticsAdapter,
} from '../src/adapters/memory/analytics';
import { trackAnalyticsEvent } from '../src/modules/analytics/track-event';
import type { AnalyticsPort } from '../src/ports/analytics';

describe('AnalyticsPort track and identify', () => {
  it('memory adapter records track calls with event name and properties', async () => {
    const analytics = createMemoryAnalyticsAdapter();

    await analytics.track('process_created', {
      event_version: 1,
      surface: 'app',
      user_id: 'user_1',
      process_id: 'proc_1',
      is_first_process: true,
      source: 'blank',
    });

    assert.equal(analytics.events.length, 1);
    assert.equal(analytics.events[0]?.name, 'process_created');
    assert.equal(analytics.events[0]?.properties.user_id, 'user_1');
    assert.equal(analytics.events[0]?.properties.process_id, 'proc_1');
  });

  it('memory adapter records identify calls', async () => {
    const analytics = createMemoryAnalyticsAdapter();

    await analytics.identify('user_1', { hobby_wedge: 'cycling' });

    assert.equal(analytics.identifies.length, 1);
    assert.equal(analytics.identifies[0]?.userId, 'user_1');
    assert.equal(analytics.identifies[0]?.traits?.hobby_wedge, 'cycling');
  });

  it('no-op adapter accepts track and identify without throwing or networking', async () => {
    const analytics: AnalyticsPort = createNoOpAnalyticsAdapter();

    await analytics.track('app_signed_in', {
      event_version: 1,
      surface: 'app',
      user_id: 'user_1',
      auth_provider: 'email',
      is_first_sign_in: true,
    });
    await analytics.identify('user_1');
  });

  it('console adapter implements the port and does not throw', async () => {
    const analytics: AnalyticsPort = createConsoleAnalyticsAdapter({
      log: () => {},
    });

    await analytics.track('run_opened', {
      event_version: 1,
      surface: 'app',
      user_id: 'user_1',
      run_id: 'run_1',
      process_id: 'proc_1',
      is_first_run_for_user: true,
      is_first_run_for_process: true,
    });
    await analytics.identify('user_1', { auth_provider: 'google' });
  });
});

describe('trackAnalyticsEvent typed helper', () => {
  it('forwards a taxonomy event name and properties to the port', async () => {
    const analytics = createMemoryAnalyticsAdapter();

    await trackAnalyticsEvent(analytics, 'landing_signup_completed', {
      event_version: 1,
      surface: 'landing',
      anonymous_id: 'anon_1',
      user_id: null,
      hobby_wedge: 'photography',
      utm_source: 'unknown',
      utm_medium: 'unknown',
      utm_campaign: 'unknown',
      utm_content: 'unknown',
    });

    assert.equal(analytics.events.length, 1);
    assert.equal(analytics.events[0]?.name, 'landing_signup_completed');
    assert.equal(analytics.events[0]?.properties.hobby_wedge, 'photography');
  });
});
