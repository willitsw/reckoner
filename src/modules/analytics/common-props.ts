import type { AnalyticsProperties } from '@/src/ports/analytics';

/** Common account-gated properties from docs/analytics-taxonomy.md. */
export function accountEventProps(
  userId: string,
  occurredAt: string = new Date().toISOString(),
): AnalyticsProperties {
  return {
    event_version: 1,
    occurred_at: occurredAt,
    surface: 'app',
    user_id: userId,
    anonymous_id: null,
  };
}
