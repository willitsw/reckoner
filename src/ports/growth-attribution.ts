/**
 * Growth-source attribution handoff (METRICS-004).
 * Landing captures UTM + hobby; this port persists a privacy-conscious snapshot
 * so activation events can join channel → user after landing→app handoff.
 *
 * Never stores email or free-text checklist answers.
 */

export type GrowthAttributionSnapshot = {
  /** Channel bucket (explicit source or utm_source); `unknown` when missing. */
  channel: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  /** Taxonomy hobby_wedge enum (or `unknown`). */
  hobbyWedge: string;
  /** Opaque pre-auth key for funnel joins. */
  anonymousId: string;
  capturedAt: string;
};

/**
 * Device-local attribution store. Implementations: memory (tests), AsyncStorage
 * (app). Feature code must not import AsyncStorage directly.
 */
export interface GrowthAttributionPort {
  save(snapshot: GrowthAttributionSnapshot): Promise<void>;
  load(): Promise<GrowthAttributionSnapshot | null>;
  clear(): Promise<void>;
}
