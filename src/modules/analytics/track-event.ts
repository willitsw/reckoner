import type {
  AnalyticsEventName,
  AnalyticsPort,
  AnalyticsProperties,
} from '@/src/ports/analytics';

/**
 * Typed track helper so call sites use taxonomy event names from
 * docs/analytics-taxonomy.md without importing a vendor SDK.
 */
export function trackAnalyticsEvent(
  analytics: AnalyticsPort,
  event: AnalyticsEventName,
  properties?: AnalyticsProperties,
): Promise<void> {
  return analytics.track(event, properties);
}
