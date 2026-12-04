# Analytics privacy and consent

METRICS-006 / `reckoner-8dw.6`. Companion to
[`analytics-taxonomy.md`](./analytics-taxonomy.md). Product and growth events
must stay proportional, understandable, and free of user-authored checklist
content.

## Decision: operational-only product events

Reckoner’s early analytics are **operational product events**, not a marketing
or advertising stack.

| Mode | Chosen? | Meaning for Reckoner |
| --- | --- | --- |
| **Operational-only** | **Yes (default)** | Only the named events in the taxonomy, with the hard privacy rules below. Used to answer activation questions in [`marketing-plan.md#early-metrics`](./marketing-plan.md#early-metrics). No ads, remarketing, or session replay. |
| Opt-out | No (for now) | Would apply if we later add non-operational tracking (e.g. third-party marketing pixels). Then ship an Account toggle and honor it in `AnalyticsPort`. |
| Opt-in | No | Would block the early funnel metrics this epic exists to measure. Revisit only if law or a vendor contract requires affirmative consent for this narrow event set. |

Until a vendor adapter ships (METRICS-002+), events must not leave the device /
local harness except through an intentional, reviewed adapter. Local and test
builds use a no-op or console adapter.

**Consent UI:** no analytics opt-in/opt-out control in Account while tracking
stays operational-only. Account and early-access surfaces carry **plain-language
copy** so users know what we measure. Adding non-operational tracking requires
updating this doc, the privacy-policy draft, and Account settings before ship.

## What is tracked

Only events and properties listed in
[`analytics-taxonomy.md`](./analytics-taxonomy.md). Summarized:

| Area | Examples |
| --- | --- |
| Landing / waitlist funnel | `landing_signup_submitted`, `landing_signup_completed` with allowlisted `hobby_wedge` and truncated UTM tokens |
| Auth handoff | `app_signed_in` with provider enum and first-sign-in boolean |
| Activation | `process_created`, `process_step_created`, `process_included`, `run_opened`, `run_step_checked`, `run_completed`, `run_started_again` |
| Templates | `template_viewed`, `template_imported` with opaque ids and category enums |
| Join keys | Opaque `user_id` / `anonymous_id`, ISO timestamps, surface enum |

Email addresses used for the waitlist or account live in auth / signup storage.
They are **not** analytics event properties.

## What is never tracked (default)

Aligns with the hard privacy rules in the taxonomy. Adapters and call sites
must refuse or strip these — do not “anonymize” by hashing content.

**Never include in analytics events:**

- Process titles (user-authored or imported)
- Step bodies, step titles as free text, checklist item wording
- Notes, captions, and other free-form user text
- URLs the user typed or attached (including media URLs and share links that
  embed titles)
- Hobby or research free-text (e.g. the early-access “recurring checklist”
  answer) — structured `hobby_wedge` enums only
- Email addresses, display names, phone numbers
- Raw device fingerprints beyond an opaque anonymous/session id when required
  for pre-auth funnels
- Session replay, keystroke capture, or screenshots of the library / run UI

Prefer counts, booleans, and allowlisted enums over strings. If a property is
not in the taxonomy, do not emit it without updating that doc first.

## Product copy (source of truth for UI strings)

Use these strings (or close paraphrases) until a full legal privacy policy is
published. Keep them short; link to the published policy when it exists.

### Account settings (`app/(tabs)/account.tsx`)

**Title:** Privacy & product analytics

**Body:** Reckoner records a small set of product events (for example: signed
in, process created, run completed) so we can see whether activation works.
We do not send your process titles, notes, step text, or URLs to analytics.
There is no advertising tracker in the app today.

### Early-access landing (`app/early-access.tsx`)

**Near the form:** We store your email and answers to contact you about the
beta. Structured hobby and source tags may be used in product metrics. Your
free-text checklist answer is for research outreach only — it is not sent as
analytics event content.

### Privacy policy draft (publishable excerpt)

When publishing a public privacy policy, include a section equivalent to:

> **Product analytics.** We use operational product analytics to understand
> signup and activation (for example whether someone created a process or
> completed a run). Event payloads use opaque identifiers and allowlisted
> enums. We do not include user-authored process titles, notes, step bodies, or
> URLs in analytics events. We do not use advertising or remarketing SDKs for
> these early metrics. If we expand tracking beyond this operational set, we
> will update this policy and provide in-app controls where required.

Full legal review and jurisdiction-specific notices are out of scope for this
bead; keep the published policy consistent with this document and the taxonomy.

## Vendor retention and export (gate before adoption)

No analytics vendor is adopted until the checklist below is filled in for that
vendor and recorded here (or in a short appendix linked from this section).

| Check | Requirement |
| --- | --- |
| Retention default | Document default retention for event payloads and identifiers. Prefer ≤ 13 months or the shortest plan that still answers weekly activation questions. |
| Deletion / export | Confirm we can delete or export a user’s analytics identifiers on account deletion or data-export request, or document an explicit gap and compensating control. |
| Subprocessors / region | Note processing regions and whether data leaves the primary hosting region. |
| Contractual use | Vendor must not sell event data or use it to train unrelated models without a written opt-out we enable. |
| Payload fit | Vendor schema must accept the taxonomy without requiring content fields; strip unknown properties at the adapter. |
| Local / test | Production credentials disabled in local and CI; no-op adapter by default. |

**Status:** No vendor selected. Fill a row below when evaluating one.

| Vendor | Retention | Deletion/export | Regions | Notes | Date |
| --- | --- | --- | --- | --- | --- |
| _(none)_ | — | — | — | Operational-only policy applies; port not wired to a SaaS backend yet. | — |

## Implementation notes

- `AnalyticsPort` (METRICS-002) should document that adapters enforce the
  never-tracked list; feature code must not pass content fields “just in case.”
- Expanding beyond operational-only (marketing pixels, broad behavioral
  tracking) is a new product decision: update this doc, taxonomy, Account copy,
  and privacy policy before enabling.
- Offline behavior for event delivery is owned by METRICS-003 instrumentation
  notes; privacy rules still apply to any queued payload.
