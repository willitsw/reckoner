/**
 * Early-access waitlist capture (GROWTH-001).
 * Feature UI depends on this port; storage adapters live at the edge.
 */
export type EarlyAccessAttribution = {
  /**
   * Channel bucket for METRICS-004. Prefer explicit `source` query param,
   * then `utm_source`. Missing attribution is `unknown`, never an error.
   */
  source: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
};

export type EarlyAccessSignupInput = {
  email: string;
  primaryHobby: string;
  recurringChecklist: string;
  attribution: EarlyAccessAttribution;
};

export type EarlyAccessSignupRecord = EarlyAccessSignupInput & {
  id: string;
  createdAt: string;
};

export interface EarlyAccessSignupPort {
  submit(input: EarlyAccessSignupInput): Promise<EarlyAccessSignupRecord>;
  /** Used by tests and the local API admin path; not required by the landing UI. */
  list(): Promise<EarlyAccessSignupRecord[]>;
}
