import { truncateUtmToken } from '@/src/domain/growth-attribution';
import type {
  EarlyAccessAttribution,
  EarlyAccessSignupInput,
} from '@/src/ports/early-access-signup';

export const EARLY_ACCESS_HOBBIES = [
  'photography',
  'cycling',
  '3d-printing',
  'other',
] as const;

export type EarlyAccessHobby = (typeof EARLY_ACCESS_HOBBIES)[number];

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Build waitlist attribution for METRICS-004.
 * UTM tokens are truncated (64 chars). Missing channel → `unknown`; missing
 * individual UTM fields stay `null` in storage (analytics maps them to
 * `unknown` via `normalizeGrowthAttribution`). Never throws.
 */
export function normalizeEarlyAccessAttribution(
  params: Record<string, unknown>,
): EarlyAccessAttribution {
  const utmSource = truncateUtmToken(asNullableString(params.utm_source ?? params.utmSource));
  const utmMedium = truncateUtmToken(asNullableString(params.utm_medium ?? params.utmMedium));
  const utmCampaign = truncateUtmToken(asNullableString(params.utm_campaign ?? params.utmCampaign));
  const utmContent = truncateUtmToken(asNullableString(params.utm_content ?? params.utmContent));
  const explicitSource = truncateUtmToken(asNullableString(params.source));

  return {
    source: explicitSource ?? utmSource ?? 'unknown',
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
  };
}

export function parseEarlyAccessSignupBody(body: unknown): EarlyAccessSignupInput {
  if (!body || typeof body !== 'object') {
    throw new Error('Signup body must be an object.');
  }
  const record = body as Record<string, unknown>;
  const email = asTrimmedString(record.email);
  const primaryHobby = asTrimmedString(record.primaryHobby);
  const recurringChecklist = asTrimmedString(record.recurringChecklist);

  if (!email) throw new Error('Email is required.');
  if (!email.includes('@')) throw new Error('Email looks invalid.');
  if (!primaryHobby) throw new Error('Primary hobby is required.');
  if (!recurringChecklist) throw new Error('Recurring checklist is required.');

  const attributionRaw =
    record.attribution && typeof record.attribution === 'object'
      ? (record.attribution as Record<string, unknown>)
      : {};

  const attribution: EarlyAccessAttribution = {
    source: asNullableString(attributionRaw.source) ?? 'unknown',
    utmSource: asNullableString(attributionRaw.utmSource ?? attributionRaw.utm_source),
    utmMedium: asNullableString(attributionRaw.utmMedium ?? attributionRaw.utm_medium),
    utmCampaign: asNullableString(attributionRaw.utmCampaign ?? attributionRaw.utm_campaign),
    utmContent: asNullableString(attributionRaw.utmContent ?? attributionRaw.utm_content),
  };

  return {
    email,
    primaryHobby,
    recurringChecklist,
    attribution,
  };
}
