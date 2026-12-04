# Analytics event taxonomy

Canonical event names, required properties, auth gates, and privacy rules for
early product and growth metrics. Implements METRICS-001 from
[`growth-beads.md`](./growth-beads.md). Events answer the questions in
[`marketing-plan.md#early-metrics`](./marketing-plan.md#early-metrics).

This is documentation only. Instrumentation lands behind `AnalyticsPort`
(METRICS-002 / reckoner-8dw.2). Do not send events to a vendor until that port
and adapter exist.

## Privacy rules (hard)

These rules apply to every event, property, and adapter:

1. **Never** include checklist body text, step titles as free text, notes,
   captions, or any other user-authored content.
2. **Never** include URLs the user typed or attached (including media URLs,
   share links, or deep links that embed titles).
3. **Never** include process titles, template titles, or hobby free-text the
   user typed into a form field meant for product research.
4. Identifiers must be opaque (UUIDs or stable internal IDs). Do not derive
   properties from content (for example, hashing a title to "anonymize" it).
5. Attribution and hobby values are **enum or allowlisted** values only (see
   property dictionary). Unknown or missing → `"unknown"`, never raw input.
6. Email addresses are not analytics properties. Signup completion is a count /
   funnel event; the address stays in the signup store, not the event payload.
7. Prefer counts and booleans over strings. If a property is not listed below,
   do not add it without updating this doc.

Consent, retention, and vendor gates live in
[`analytics-privacy.md`](./analytics-privacy.md) (METRICS-006 /
reckoner-8dw.6). Treat these events as **operational product signals** and keep
payloads minimal.

## Auth gates

| Gate | Meaning |
| --- | --- |
| `pre_auth` | Allowed before the visitor has a Reckoner account. May fire on the landing page or a public template page. Use an anonymous/session key if needed; do not invent a user id. |
| `account` | Requires a signed-in Reckoner account. Attach the stable `user_id` from auth. |

| Event | Gate |
| --- | --- |
| `landing_signup_submitted` | `pre_auth` |
| `landing_signup_completed` | `pre_auth` |
| `template_viewed` | `pre_auth` |
| `app_signed_in` | `account` |
| `process_created` | `account` |
| `process_step_created` | `account` |
| `process_included` | `account` |
| `run_opened` | `account` |
| `run_step_checked` | `account` |
| `run_completed` | `account` |
| `run_started_again` | `account` |
| `template_imported` | `account` |

`template_viewed` may also fire for signed-in users; the gate means it is
**allowed** pre-auth, not that auth is forbidden.

## Common properties

Every event includes:

| Property | Type | Required | Notes |
| --- | --- | --- | --- |
| `event_name` | string | yes | One of the names below. |
| `event_version` | int | yes | Start at `1`. Bump when required properties change. |
| `occurred_at` | ISO-8601 UTC string | yes | Client event time. |
| `surface` | enum | yes | `landing` \| `app` \| `public_template` |
| `user_id` | string \| null | yes when gate=`account` | Opaque auth user id. Null for `pre_auth`. |
| `anonymous_id` | string \| null | yes when gate=`pre_auth` | Opaque session/device key for funnel joins. Optional once `user_id` exists. |

Do not put platform, OS version, or device model in the first taxonomy unless
needed for a concrete dashboard question.

## Attribution properties (optional join keys)

Used on landing and signup events so METRICS-004 can join channel → activation.
Missing values are `"unknown"`, never omitted as an error.

| Property | Type | Allowed values |
| --- | --- | --- |
| `utm_source` | string | Raw UTM token truncated to 64 chars, or `"unknown"` |
| `utm_medium` | string | Same |
| `utm_campaign` | string | Same |
| `utm_content` | string | Same |
| `hobby_wedge` | enum | `photography` \| `cycling` \| `3d_printing` \| `camping` \| `makers` \| `other` \| `unknown` |

`hobby_wedge` is the **structured** landing answer (select/radio), not the
free-form "what recurring checklist…" research field. That free-form answer is
product research storage only and **must not** appear in analytics.

## Events

### `landing_signup_submitted`

Visitor submits the early-access / beta form.

| Property | Required | Notes |
| --- | --- | --- |
| Common + attribution | yes | |
| `hobby_wedge` | yes | Structured hobby; `"unknown"` if blank. |

**Answers:** landing page conversion rate (denominator with page views if added
later; numerator starts at completed).

### `landing_signup_completed`

Signup was accepted and stored successfully (distinct from submit click).

| Property | Required | Notes |
| --- | --- | --- |
| Common + attribution | yes | |
| `hobby_wedge` | yes | Same allowlist as submit. |

**Answers:** email signups by hobby; landing conversion when paired with
submit / page views.

### `app_signed_in`

User completes sign-in (any provider) and enters the app session.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `auth_provider` | yes | `email` \| `apple` \| `google` \| `other` \| `unknown` |
| `is_first_sign_in` | yes | boolean |

**Answers:** handoff from landing interest → account; activation funnel start.

### `process_created`

User creates a new process definition.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `process_id` | yes | Opaque id |
| `is_first_process` | yes | boolean for this user |
| `source` | yes | `blank` \| `template_import` \| `duplicate` \| `unknown` |

**Answers:** first process created; processes per active user (count of this
event); which hobby cohorts activate (join via signup attribution / user).

### `process_step_created`

User adds a step to a process definition.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `process_id` | yes | Opaque id |
| `step_id` | yes | Opaque id |
| `is_first_step_for_process` | yes | boolean |
| `step_kind` | yes | `check` \| `note_slot` \| `media_slot` \| `include` \| `other` \| `unknown` — kind only, never body |

**Answers:** depth of first-use; distinguishes empty shells from useful
checklists without reading content.

### `process_included`

User nests one process inside another (include edge created).

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `parent_process_id` | yes | Opaque id |
| `child_process_id` | yes | Opaque id |
| `is_first_include_for_user` | yes | boolean |

**Answers:** number of nested includes created; whether nesting is understood.

### `run_opened`

User opens a run of a process (starts or resumes viewing the live checklist).

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `run_id` | yes | Opaque id |
| `process_id` | yes | Opaque id |
| `is_first_run_for_user` | yes | boolean |
| `is_first_run_for_process` | yes | boolean |

**Answers:** first run opened; process-created → run-opened conversion.

### `run_step_checked`

User marks a run step complete (or toggles checked → checked state that counts
as progress). Fire once per intentional check action; do not fire on re-render.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `run_id` | yes | Opaque id |
| `process_id` | yes | Opaque id |
| `step_id` | yes | Opaque id |
| `checked` | yes | boolean (`true` when checked) |

**Answers:** engagement during a run without reading step text.

### `run_completed`

User completes a run.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `run_id` | yes | Opaque id |
| `process_id` | yes | Opaque id |
| `is_first_completion_for_user` | yes | boolean |
| `checked_step_count` | yes | non-negative int |
| `included_process_count` | yes | non-negative int of nested includes present in the run |

**Answers:** first run completed; run-opened → run-completed conversion.

### `run_started_again`

User starts a **new** run of a process they have already completed at least
once (return / reuse signal). Prefer this over counting `run_opened` alone.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `run_id` | yes | New run id |
| `process_id` | yes | Opaque id |
| `prior_completed_run_count` | yes | int ≥ 1 |

**Answers:** return usage — user runs a process again.

### `template_viewed`

Visitor or user views a public / seed template.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`pre_auth` allowed) | yes | |
| `template_id` | yes | Opaque id |
| `template_category` | yes | `photography` \| `cycling` \| `3d_printing` \| `camping` \| `makers` \| `other` \| `unknown` |
| `has_nested_include` | yes | boolean |

**Answers:** which template categories attract attention / signups (join to
signup attribution when available).

### `template_imported`

Signed-in user imports a template into their library.

| Property | Required | Notes |
| --- | --- | --- |
| Common (`account`) | yes | |
| `template_id` | yes | Opaque id |
| `template_category` | yes | Same allowlist as viewed |
| `resulting_process_id` | yes | Opaque id of created process |
| `has_nested_include` | yes | boolean |

**Answers:** template → activation path; supports the template-sharing loop
(GROWTH-007) without exposing template body text.

## Mapping to early marketing questions

| Early metric ([marketing-plan.md](./marketing-plan.md#early-metrics)) | Primary events |
| --- | --- |
| Landing page conversion rate | `landing_signup_submitted`, `landing_signup_completed` (+ page views later) |
| Email signups by hobby | `landing_signup_completed.hobby_wedge` |
| First process created | `process_created` where `is_first_process=true` |
| First run opened | `run_opened` where `is_first_run_for_user=true` |
| First run completed | `run_completed` where `is_first_completion_for_user=true` |
| Return usage | `run_started_again` |
| Processes per active user | count of `process_created` per `user_id` |
| Nested includes created | count of `process_included` |
| Template categories that attract signups | `template_viewed` / `template_imported` by `template_category`, joined to signup attribution |
| Core question: which hobby understands Reckoner | Cohort by `hobby_wedge` through activation events above |

Weekly activation board (definitions, filters, SQL sketches):  
[`activation-dashboard.md`](./activation-dashboard.md) (METRICS-005).

## Offline delivery (METRICS-003)

**Policy: drop intentionally** while analytics uses the no-op / console adapters.
Call sites still invoke `AnalyticsPort.track`; there is no feature-level queue.
A future vendor adapter may queue and flush without changing those call sites.
See [`src/modules/analytics/README.md`](../src/modules/analytics/README.md).

## Out of scope for this taxonomy

- Vendor SDK choice and adapter wiring (METRICS-002 — landed).
- Consent mode, Account / landing copy, and vendor retention gates — see
  [`analytics-privacy.md`](./analytics-privacy.md) (METRICS-006).
- Page-view / impression events for precise landing conversion denominators
  (add later if needed; not required for the initial event list).
