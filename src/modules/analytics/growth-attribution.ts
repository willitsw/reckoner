import {
  buildGrowthAttributionSnapshot,
  buildLandingSignupAnalyticsProperties,
  growthAttributionFromSignup,
} from '@/src/domain/growth-attribution';
import { trackAnalyticsEvent } from '@/src/modules/analytics/track-event';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type {
  EarlyAccessSignupInput,
  EarlyAccessSignupPort,
  EarlyAccessSignupRecord,
} from '@/src/ports/early-access-signup';
import type { GrowthAttributionPort } from '@/src/ports/growth-attribution';

export type SubmitEarlyAccessWithAttributionOptions = {
  earlyAccess: EarlyAccessSignupPort;
  analytics: AnalyticsPort;
  attributionStore: GrowthAttributionPort;
  input: EarlyAccessSignupInput;
  anonymousId: string;
  /** Injectable clock for tests. */
  now?: () => Date;
};

async function safeTrack(
  analytics: AnalyticsPort,
  event: 'landing_signup_submitted' | 'landing_signup_completed',
  properties: ReturnType<typeof buildLandingSignupAnalyticsProperties>,
): Promise<void> {
  try {
    await trackAnalyticsEvent(analytics, event, properties);
  } catch {
    // Attribution analytics must not block waitlist capture.
  }
}

/**
 * Submit early-access signup, emit landing attribution events, and persist a
 * handoff snapshot for later identify/activation joins (METRICS-004).
 *
 * Analytics failures are swallowed so signup storage remains reliable.
 */
export async function submitEarlyAccessWithAttribution(
  options: SubmitEarlyAccessWithAttributionOptions,
): Promise<EarlyAccessSignupRecord> {
  const occurredAt = (options.now ?? (() => new Date()))().toISOString();
  const growth = growthAttributionFromSignup(options.input.attribution);
  const properties = buildLandingSignupAnalyticsProperties({
    attribution: growth,
    primaryHobby: options.input.primaryHobby,
    anonymousId: options.anonymousId,
    occurredAt,
  });

  await safeTrack(options.analytics, 'landing_signup_submitted', properties);

  const record = await options.earlyAccess.submit(options.input);

  await safeTrack(options.analytics, 'landing_signup_completed', {
    ...properties,
    occurred_at: (options.now ?? (() => new Date()))().toISOString(),
  });

  try {
    await options.attributionStore.save(
      buildGrowthAttributionSnapshot({
        attribution: growth,
        primaryHobby: options.input.primaryHobby,
        anonymousId: options.anonymousId,
        capturedAt: occurredAt,
      }),
    );
  } catch {
    // Handoff persistence is best-effort on the same device.
  }

  return record;
}

/**
 * Attach stored landing attribution to a signed-in user via `identify`.
 * Call after auth completes so activation events can join by channel/hobby.
 * No-op (no throw) when nothing is stored.
 */
export async function attachStoredGrowthAttribution(
  analytics: AnalyticsPort,
  attributionStore: GrowthAttributionPort,
  userId: string,
): Promise<void> {
  const snapshot = await attributionStore.load();
  if (!snapshot) return;

  await analytics.identify(userId, {
    channel: snapshot.channel,
    hobby_wedge: snapshot.hobbyWedge,
    utm_source: snapshot.utmSource,
    utm_medium: snapshot.utmMedium,
    utm_campaign: snapshot.utmCampaign,
    utm_content: snapshot.utmContent,
    anonymous_id: snapshot.anonymousId,
    attribution_captured_at: snapshot.capturedAt,
  });
}
