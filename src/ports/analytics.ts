/**
 * Product analytics (METRICS-002). Feature code depends on this port only;
 * vendor SDKs stay in adapters at the edge.
 *
 * Event names and required properties: docs/analytics-taxonomy.md.
 * Never include user-authored content (titles, notes, URLs, checklist bodies).
 */

/** Canonical event names from docs/analytics-taxonomy.md. */
export type AnalyticsEventName =
  | 'landing_signup_submitted'
  | 'landing_signup_completed'
  | 'app_signed_in'
  | 'process_created'
  | 'process_step_created'
  | 'process_included'
  | 'run_opened'
  | 'run_step_checked'
  | 'run_completed'
  | 'run_started_again'
  | 'template_viewed'
  | 'template_imported';

/** Opaque string properties only — no free-form user content. */
export type AnalyticsProperties = Record<string, string | number | boolean | null>;

export type AnalyticsIdentifyTraits = Record<string, string | number | boolean | null>;

/**
 * Track product/growth events and optionally attach a stable user identity.
 * Implementations: memory (tests), console/no-op (local), vendor adapters later.
 */
export interface AnalyticsPort {
  track(event: AnalyticsEventName | string, properties?: AnalyticsProperties): Promise<void>;
  identify(userId: string, traits?: AnalyticsIdentifyTraits): Promise<void>;
}
