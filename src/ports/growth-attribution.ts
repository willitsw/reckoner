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
 * Narrow key/value surface for device-local stores (AsyncStorage in app,
 * in-memory in tests). Lives on the port so feature modules never import
 * adapter types for injection.
 */
export type GrowthAttributionStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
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
