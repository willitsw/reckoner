import type { EarlyAccessAttribution, EarlyAccessSignupRecord } from '@/src/ports/early-access-signup';
import type { AnalyticsProperties } from '@/src/ports/analytics';
import type { GrowthAttributionSnapshot } from '@/src/ports/growth-attribution';

/** Taxonomy hobby_wedge allowlist (docs/analytics-taxonomy.md). */
export const HOBBY_WEDGES = [
  'photography',
  'cycling',
  '3d_printing',
  'camping',
  'makers',
  'other',
  'unknown',
] as const;

export type HobbyWedge = (typeof HOBBY_WEDGES)[number];

/** Privacy-conscious growth attribution for analytics join keys. */
export type GrowthAttribution = {
  /** Channel bucket: explicit `source` query, else utm_source, else `unknown`. */
  channel: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
};

const UTM_MAX_LEN = 64;

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Truncate raw UTM tokens per taxonomy (64 chars). Empty → null. */
export function truncateUtmToken(value: string | null | undefined): string | null {
  const trimmed = asNullableString(value);
  if (!trimmed) return null;
  return trimmed.length > UTM_MAX_LEN ? trimmed.slice(0, UTM_MAX_LEN) : trimmed;
}

function utmOrUnknown(value: string | null | undefined): string {
  return truncateUtmToken(value) ?? 'unknown';
}

/**
 * Parse landing query / body params into analytics-ready attribution.
 * Missing values become explicit `unknown` — never throws.
 */
export function normalizeGrowthAttribution(
  params: Record<string, unknown>,
): GrowthAttribution {
  const utmSource = utmOrUnknown(asNullableString(params.utm_source ?? params.utmSource));
  const utmMedium = utmOrUnknown(asNullableString(params.utm_medium ?? params.utmMedium));
  const utmCampaign = utmOrUnknown(asNullableString(params.utm_campaign ?? params.utmCampaign));
  const utmContent = utmOrUnknown(asNullableString(params.utm_content ?? params.utmContent));
  const explicitSource = truncateUtmToken(asNullableString(params.source));

  return {
    channel: explicitSource ?? (utmSource !== 'unknown' ? utmSource : 'unknown'),
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
  };
}

/** Map waitlist / landing hobby answers onto the taxonomy allowlist. */
export function mapHobbyWedge(primaryHobby: string | null | undefined): HobbyWedge {
  const raw = asNullableString(primaryHobby)?.toLowerCase();
  if (!raw) return 'unknown';

  const normalized = raw.replace(/-/g, '_');
  if ((HOBBY_WEDGES as readonly string[]).includes(normalized)) {
    return normalized as HobbyWedge;
  }

  // Landing chips use `3d-printing`; taxonomy uses `3d_printing`.
  if (raw === '3d-printing' || raw === '3d printing') return '3d_printing';

  return 'unknown';
}

/** Convert stored signup attribution into analytics GrowthAttribution. */
export function growthAttributionFromSignup(
  attribution: EarlyAccessAttribution,
): GrowthAttribution {
  return normalizeGrowthAttribution({
    source: attribution.source,
    utm_source: attribution.utmSource,
    utm_medium: attribution.utmMedium,
    utm_campaign: attribution.utmCampaign,
    utm_content: attribution.utmContent,
  });
}

export type LandingSignupAnalyticsInput = {
  attribution: GrowthAttribution;
  primaryHobby: string | null | undefined;
  anonymousId: string;
  occurredAt?: string;
  eventVersion?: number;
};

/**
 * Properties for `landing_signup_*` events. Never includes email or free-text
 * checklist answers (docs/analytics-privacy.md).
 */
export function buildLandingSignupAnalyticsProperties(
  input: LandingSignupAnalyticsInput,
): AnalyticsProperties {
  const { attribution } = input;
  return {
    event_version: input.eventVersion ?? 1,
    occurred_at: input.occurredAt ?? new Date().toISOString(),
    surface: 'landing',
    user_id: null,
    anonymous_id: input.anonymousId,
    hobby_wedge: mapHobbyWedge(input.primaryHobby),
    channel: attribution.channel,
    utm_source: attribution.utmSource,
    utm_medium: attribution.utmMedium,
    utm_campaign: attribution.utmCampaign,
    utm_content: attribution.utmContent,
  };
}

export type ChannelHobbyGroup = {
  channel: string;
  hobby: string;
  count: number;
};

/** Group waitlist records by channel (`attribution.source`) and primary hobby. */
export function groupSignupsByChannelAndHobby(
  records: readonly EarlyAccessSignupRecord[],
): ChannelHobbyGroup[] {
  const counts = new Map<string, ChannelHobbyGroup>();

  for (const record of records) {
    const channel = asNullableString(record.attribution?.source) ?? 'unknown';
    const hobby = asNullableString(record.primaryHobby) ?? 'unknown';
    const key = `${channel}\0${hobby}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { channel, hobby, count: 1 });
    }
  }

  return [...counts.values()];
}

/** Build a durable handoff snapshot from signup + analytics attribution. */
export function buildGrowthAttributionSnapshot(input: {
  attribution: GrowthAttribution;
  primaryHobby: string | null | undefined;
  anonymousId: string;
  capturedAt?: string;
}): GrowthAttributionSnapshot {
  return {
    channel: input.attribution.channel,
    utmSource: input.attribution.utmSource,
    utmMedium: input.attribution.utmMedium,
    utmCampaign: input.attribution.utmCampaign,
    utmContent: input.attribution.utmContent,
    hobbyWedge: mapHobbyWedge(input.primaryHobby),
    anonymousId: input.anonymousId,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
  };
}
