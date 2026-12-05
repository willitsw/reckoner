# Growth and metrics beads

Status: epic `reckoner-8dw` is closed and this document is historical. Do not treat it as a backlog; see `bd show reckoner-8dw`.

This document captured actionable growth work as small beads. The
metric-tracking beads should follow the repo architecture rule: product code
depends on a tracking port, and analytics vendors live behind adapters at the
edge.

## Metric-tracking beads

### METRICS-001: Define the analytics event taxonomy

**Goal:** Decide the first set of product and growth events before adding any
analytics vendor.

**Status:** Documented in
[`analytics-taxonomy.md`](./analytics-taxonomy.md) (event names, properties,
auth gates, privacy rules, and mapping to early marketing questions).

**Scope:**

- Define event names, required properties, and privacy rules.
- Keep event names tied to user-visible behavior, not implementation details.
- Document which events are allowed before sign-in and which require an account.

**Initial events:**

- `landing_signup_submitted`
- `landing_signup_completed`
- `app_signed_in`
- `process_created`
- `process_step_created`
- `process_included`
- `run_opened`
- `run_step_checked`
- `run_completed`
- `run_started_again`

**Acceptance criteria:**

- Event list is documented with descriptions and required properties.
- No event includes checklist body text, notes, URLs, or other user-authored
  content.
- Events can answer the early marketing questions from
  [`marketing-plan.md`](./marketing-plan.md#early-metrics).

### METRICS-002: Add an analytics port and no-op adapter

**Goal:** Make tracking available without coupling screens or modules to a
vendor SDK.

**Scope:**

- Add an `AnalyticsPort` interface under `src/ports/`.
- Add a no-op or console adapter for local development.
- Wire the adapter in the DI container.
- Expose a small helper for typed event calls if it reduces duplicate property
  handling.

**Acceptance criteria:**

- App code imports the port/helper only, not a vendor SDK.
- Tests can run without network access or analytics credentials.
- Local development does not send production analytics.

### METRICS-003: Instrument activation events

**Goal:** Track the first-use path from account entry to first useful process.

**Scope:**

- Track sign-in completion.
- Track process creation.
- Track first step creation.
- Track first included process.
- Track first run opened.
- Track first run completed.

**Acceptance criteria:**

- Events fire once per user action and do not double-fire on re-render.
- Event properties include stable identifiers where needed, but not
  user-authored checklist content.
- Offline behavior is defined: either queue events through the adapter or drop
  them intentionally with clear documentation.

### METRICS-004: Instrument growth-source attribution

**Goal:** Connect signups to launch channels and hobby wedges.

**Scope:**

- Capture landing-page source parameters such as `utm_source`, `utm_medium`,
  `utm_campaign`, and `utm_content`.
- Capture the signup answer for primary hobby if a landing page exists.
- Store attribution in a privacy-conscious way that can be joined to activation
  events.

**Acceptance criteria:**

- Signups can be grouped by channel and hobby.
- Attribution survives the handoff from landing page to app when technically
  feasible.
- Missing attribution is handled explicitly as `unknown`, not as an error.

### METRICS-005: Build the first activation dashboard

**Goal:** Make weekly product decisions from a small set of reliable metrics.

**Scope:**

- Report signups by source and hobby.
- Report signup-to-process-created conversion.
- Report process-created-to-run-opened conversion.
- Report run-opened-to-run-completed conversion.
- Report repeated-run usage.
- Report nested-include usage.

**Acceptance criteria:**

- Dashboard answers whether a launch channel produced activated users, not just
  visitors.
- Metrics can be filtered by hobby wedge.
- Definitions are documented next to the dashboard or in this doc.

**Delivered:** [`activation-dashboard.md`](./activation-dashboard.md) (definitions,
event→funnel map, hobby/channel filters, vendor + SQL sketches) and pure report
helpers in `src/domain/activation-dashboard.ts`.

### METRICS-006: Add privacy and consent notes

**Goal:** Keep tracking understandable and proportional before expanding
analytics.

**Delivered in:** [`analytics-privacy.md`](./analytics-privacy.md) (decision:
operational-only product events; tracked / never-tracked lists; vendor
retention gate; Account and early-access copy; privacy-policy draft excerpt).
Taxonomy hard rules remain in [`analytics-taxonomy.md`](./analytics-taxonomy.md).

**Scope:**

- Document what is tracked and what is never tracked.
- Decide whether analytics is opt-in, opt-out, or limited to operational
  product events.
- Add copy for privacy policy or account settings if needed.

**Acceptance criteria:**

- User-authored process titles, notes, step bodies, and URLs are excluded from
  analytics events by default.
- Any vendor-specific data retention or export limits are documented before
  adopting the vendor.

## Other actionable growth beads

### GROWTH-001: Create the early-access landing page

**Goal:** Collect interested users and learn which hobby wedge resonates.

**Scope:**

- Build a simple landing page with the positioning from
  [`marketing-plan.md`](./marketing-plan.md).
- Include three example workflows: photography, cycling, and 3D printing.
- Capture email, primary hobby, and the recurring checklist the visitor wants.

**Acceptance criteria:**

- The page has one primary call to action.
- Signup submissions are stored somewhere reliable.
- Source attribution can be added by `METRICS-004`.

### GROWTH-002: Write the first three template posts

**Goal:** Give communities something useful before asking them to try the app.

**Scope:**

- Camera bag checklist for weekend shoots.
- Bike tune-up checklist before a long ride.
- 3D printer maintenance checklist.

**Drafts:** [`docs/community-posts/`](./community-posts/) — camera bag,
bike tune-up, and 3D printer maintenance. Each ends with a short Reckoner
mention and the `/early-access` path, plus an ask for community
additions/corrections. Index: [`community-posts/README.md`](./community-posts/README.md).

**Acceptance criteria:**

- Each post stands alone as useful content.
- Each post includes a short Reckoner mention and early-access link.
- Each post asks for additions or corrections from the community.

### GROWTH-003: Create a reusable demo asset

**Goal:** Make the product understandable in seconds.

**Scope:**

- Record or mock a short flow: create a process, include another process, run the
  checklist, complete it.
- Use one concrete example, such as "Pack camera bag" including "Camera body
  check."

**Delivered (in-repo):**

- Seed + storyboard: [`src/dev/demo-asset/pack-camera-bag.seed.json`](../src/dev/demo-asset/pack-camera-bag.seed.json)
- Seeder / run replay: [`src/dev/seed-demo-asset.ts`](../src/dev/seed-demo-asset.ts)
- Capture & reuse notes: [`demo-asset.md`](./demo-asset.md)

**Acceptance criteria:**

- The asset can be used on the landing page and in community launch posts.
- The demo shows nesting, because that is the strongest differentiator.
- No real user data appears in the asset.

### GROWTH-004: Build a seed template library for launch

**Goal:** Give new users immediate examples that match the launch niches.

**Scope:**

- Prepare launch-ready templates for photography, cycling, and 3D printing.
- Keep templates practical and editable.
- Decide whether templates are only demo content or importable starter content.

**Acceptance criteria:**

- Each template demonstrates a real recurring workflow.
- At least one template demonstrates nested processes.
- The template copy matches the positioning in the marketing plan.

**Decision (implemented):** Importable starter content via `seedLaunchTemplates` /
`src/dev/launch-templates.ts` — real editable `Process` rows through the process
port. Opt-in only (not auto-seeded for new accounts). Starter content is seeded into
the user's own private library; there is no public marketplace or shared
template page. See `src/dev/README.md`.

### GROWTH-005: Plan the community-posting checklist

**Goal:** Promote without spamming communities.

**Deliverable:** [`community-posting-checklist.md`](./community-posting-checklist.md)
(uses drafts in [`community-posts/`](./community-posts/) and
[`demo-asset.md`](./demo-asset.md)).

**Scope:**

- List target communities by hobby wedge.
- Record each community's self-promotion rules.
- Draft a useful-checklist-first post for each wedge.
- Track where each post was shared and what response it received.

**Acceptance criteria:**

- Every post leads with a useful workflow or question.
- Each community's rules are checked before posting.
- Responses are summarized into product or messaging learnings.

### GROWTH-006: Add an early-user interview script

**Goal:** Learn why activated users did or did not come back.

**Script:** [`early-user-interview.md`](./early-user-interview.md)

**Scope:**

- Ask which hobby they used Reckoner for.
- Ask what they created first.
- Ask whether they ran it more than once.
- Ask whether nesting made sense.
- Ask what felt confusing or missing.
- Ask whether they would be disappointed if Reckoner disappeared.

**Acceptance criteria:**

- Interview notes produce at least one concrete product, onboarding, or messaging
  action.
- Notes avoid collecting sensitive personal data.
- Findings can be grouped by hobby wedge.

### GROWTH-007: Design the template-sharing loop — CANCELLED

**Status:** Cancelled / superseded by the private-first product decision.

**Why:** Reckoner works like Obsidian: each user has a private collection of
processes. There are no public process pages, public discovery, public template
slugs, publish action, or "import from a public page" acquisition loop. The
original design doc (`template-sharing.md`, bead `reckoner-8dw.13`) was removed.

**Planned instead (design TBD):** direct sharing with specific people and
collaboration on a single process or item. Not designed or scheduled; file a new
bead when the design starts.

**Cancelled follow-ons** (ids kept for traceability): `reckoner-8dw.13` design
doc; `reckoner-8dw.14` SharedTemplate port + memory adapter; `reckoner-8dw.15`
public snapshot schema/RLS; `reckoner-8dw.16` official seed slugs;
`reckoner-8dw.17` public `/t/...` page; `reckoner-8dw.18` import flow;
`reckoner-8dw.19` in-app publish confirmation UI. The `template_viewed` and
`template_imported` events were dropped with them.
