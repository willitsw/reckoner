# First activation dashboard (METRICS-005)

Weekly product decisions from a small set of reliable metrics. Answers:

> Did a launch channel produce **activated users**, not just visitors or
> waitlist emails?

Implements METRICS-005 from [`growth-beads.md`](./growth-beads.md). Event names
and privacy rules come from [`analytics-taxonomy.md`](./analytics-taxonomy.md)
and [`analytics-privacy.md`](./analytics-privacy.md). Product code stays on
`AnalyticsPort`; this doc + pure helpers are the durable “dashboard.”

In-repo helpers: [`src/domain/activation-dashboard.ts`](../src/domain/activation-dashboard.ts)
(`buildActivationFunnelReport`). Tests: `tests/activation-dashboard.test.ts`.

## Metric definitions

| Metric | Definition | Primary events / props |
| --- | --- | --- |
| **Signups by source/hobby** | Count of successfully stored early-access signups, grouped by growth `channel` and structured `hobby_wedge`. | `landing_signup_completed` with `channel`, `hobby_wedge` (missing → `"unknown"`) |
| **Signup → process-created** | Share of signup cohort that creates at least one process. Prefer person-level join via `identify.anonymous_id` ↔ landing `anonymous_id`; otherwise cohort rate (filtered process users ÷ filtered signups). | Denom: `landing_signup_completed`. Numer: distinct `user_id` on `process_created` |
| **Process-created → run-opened** | Among users who created a process, share who open at least one run. | Distinct `user_id` on `process_created` → `run_opened` |
| **Run-opened → run-completed** | Among users who opened a run, share who complete at least one run. | Distinct `user_id` on `run_opened` → `run_completed` |
| **Repeated-run usage** | Users who start a **new** run of a process they already completed. | Distinct `user_id` on `run_started_again` |
| **Nested-include usage** | Users (and edge count) who nest one process inside another. | Distinct `user_id` + count of `process_included` |

### What “activated” means here

For launch-channel review, a user is **activated** when they create a process
(`process_created`). Deeper steps (run opened, run completed, repeat, include)
are reported separately so a channel that only yields waitlist emails is
visibly different from one that yields checklist authors and runners.

Do **not** treat landing page views alone as activation. Page views are out of
scope for the first taxonomy; signup completion is the top-of-funnel count.

### Cohort and filter rules

- **Hobby wedge filter:** taxonomy enum on signup events
  (`hobby_wedge`) and on `AnalyticsPort.identify` traits after
  `attachStoredGrowthAttribution`. Values:
  `photography` \| `cycling` \| `3d_printing` \| `camping` \| `makers` \|
  `other` \| `unknown`. Free-text checklist answers are never used.
- **Channel / source filter:** growth `channel` (explicit `source` query, else
  `utm_source`, else `unknown`) from METRICS-004. Also available as
  `utm_medium` / `utm_campaign` / `utm_content` for drill-down, not required
  for the weekly board.
- Missing attribution is `"unknown"`, never an error or blank cell that looks
  like a bug.
- Account events without identify traits are attributed as
  `hobby_wedge=unknown`, `channel=unknown` so they still appear when filters
  are `all`.

### Rates

Rates are **user-based** (distinct `user_id`), not event-based:

```
signup → process-created     = activated_from_signup / joined_signups
                               (fallback: process_users / signup_count)
process-created → run-opened = users with both events / process_users
run-opened → run-completed   = users with both events / run_opened_users
```

Null when the denominator is zero. Do not invent 0% for empty cohorts.

## Event → funnel mapping

```
landing_signup_submitted ─┐
landing_signup_completed ─┴─► Signups by source/hobby
         │
         │  identify(user_id, { channel, hobby_wedge, anonymous_id, … })
         ▼
app_signed_in
process_created ──────────────► Signup → process-created (activation)
process_step_created            (supporting depth; not on weekly board)
process_included ─────────────► Nested-include usage
run_opened ───────────────────► Process-created → run-opened
run_step_checked                (supporting; not on weekly board)
run_completed ────────────────► Run-opened → run-completed
run_started_again ────────────► Repeated-run usage
```

Template events (`template_viewed`, `template_imported`) support growth
content loops but are **not** required for the first weekly activation board.
Join them later by `template_category` ≈ hobby wedge when useful.

## How to filter by hobby wedge / growth source

### In-repo helper

```ts
import { buildActivationFunnelReport } from '@/src/domain/activation-dashboard';

const report = buildActivationFunnelReport(events, identifies, {
  hobbyWedge: 'cycling', // or 'all'
  channel: 'reddit',     // or 'all'
});
```

`events` / `identifies` match the memory analytics adapter shape
(`createMemoryAnalyticsAdapter().events` / `.identifies`) or any export mapped
to taxonomy event names and property keys.

### Vendor dashboard (port event names only)

Until a vendor adapter is adopted, configure charts against these **exact**
`AnalyticsPort` event names (no SDK-specific aliases):

| Chart | Query idea |
| --- | --- |
| Signups by source/hobby | Count `landing_signup_completed` break down by `channel`, `hobby_wedge` |
| Signup → process | Unique users with `process_created` ÷ unique signups (join on `anonymous_id` / identify traits) |
| Process → run | Unique users with `run_opened` among users with `process_created` |
| Run → complete | Unique users with `run_completed` among users with `run_opened` |
| Repeat runs | Unique users with `run_started_again` |
| Includes | Unique users + count of `process_included` |

Add dashboard filters (or saved views) for `hobby_wedge` and `channel`.
Keep the same privacy rules: no titles, notes, URLs, or emails in charts.

### SQL / query sketches (generic event ledger)

Assumes a flat table `analytics_events(event_name, user_id, anonymous_id,
occurred_at, properties jsonb)` and `analytics_identifies(user_id, traits jsonb)`.
Adapt column names to the chosen vendor export.

```sql
-- Signups by source and hobby (weekly window)
SELECT
  COALESCE(properties->>'channel', properties->>'utm_source', 'unknown') AS channel,
  COALESCE(properties->>'hobby_wedge', 'unknown') AS hobby_wedge,
  COUNT(*) AS signups
FROM analytics_events
WHERE event_name = 'landing_signup_completed'
  AND occurred_at >= :week_start
  AND occurred_at < :week_end
  AND (:hobby = 'all' OR properties->>'hobby_wedge' = :hobby)
  AND (:channel = 'all' OR COALESCE(properties->>'channel', properties->>'utm_source', 'unknown') = :channel)
GROUP BY 1, 2
ORDER BY 1, 2;

-- Person-level signup → process-created via anonymous_id
WITH signups AS (
  SELECT properties->>'anonymous_id' AS anonymous_id
  FROM analytics_events
  WHERE event_name = 'landing_signup_completed'
    AND occurred_at >= :week_start AND occurred_at < :week_end
    AND (:hobby = 'all' OR properties->>'hobby_wedge' = :hobby)
    AND (:channel = 'all' OR COALESCE(properties->>'channel', 'unknown') = :channel)
),
joined AS (
  SELECT i.user_id
  FROM signups s
  JOIN analytics_identifies i
    ON i.traits->>'anonymous_id' = s.anonymous_id
),
activated AS (
  SELECT DISTINCT e.user_id
  FROM analytics_events e
  JOIN joined j ON j.user_id = e.user_id
  WHERE e.event_name = 'process_created'
)
SELECT
  (SELECT COUNT(*) FROM joined) AS joined_signups,
  (SELECT COUNT(*) FROM activated) AS activated_users,
  CASE WHEN (SELECT COUNT(*) FROM joined) = 0 THEN NULL
       ELSE (SELECT COUNT(*) FROM activated)::float
            / (SELECT COUNT(*) FROM joined)
  END AS signup_to_process_rate;

-- Process → run → complete (filter users by identify traits)
WITH cohort AS (
  SELECT user_id
  FROM analytics_identifies
  WHERE (:hobby = 'all' OR traits->>'hobby_wedge' = :hobby)
    AND (:channel = 'all' OR COALESCE(traits->>'channel', 'unknown') = :channel)
),
flags AS (
  SELECT
    c.user_id,
    BOOL_OR(e.event_name = 'process_created') AS did_process,
    BOOL_OR(e.event_name = 'run_opened') AS did_open,
    BOOL_OR(e.event_name = 'run_completed') AS did_complete,
    BOOL_OR(e.event_name = 'run_started_again') AS did_repeat,
    BOOL_OR(e.event_name = 'process_included') AS did_include,
    COUNT(*) FILTER (WHERE e.event_name = 'process_included') AS include_events
  FROM cohort c
  LEFT JOIN analytics_events e ON e.user_id = c.user_id
  GROUP BY c.user_id
)
SELECT
  COUNT(*) FILTER (WHERE did_process) AS process_users,
  COUNT(*) FILTER (WHERE did_open) AS run_open_users,
  COUNT(*) FILTER (WHERE did_complete) AS run_complete_users,
  COUNT(*) FILTER (WHERE did_repeat) AS repeated_run_users,
  COUNT(*) FILTER (WHERE did_include) AS nested_include_users,
  COALESCE(SUM(include_events), 0) AS nested_include_events,
  CASE WHEN COUNT(*) FILTER (WHERE did_process) = 0 THEN NULL
       ELSE COUNT(*) FILTER (WHERE did_process AND did_open)::float
            / COUNT(*) FILTER (WHERE did_process)
  END AS process_to_run_rate,
  CASE WHEN COUNT(*) FILTER (WHERE did_open) = 0 THEN NULL
       ELSE COUNT(*) FILTER (WHERE did_open AND did_complete)::float
            / COUNT(*) FILTER (WHERE did_open)
  END AS run_to_complete_rate
FROM flags;
```

## Weekly review checklist

1. Filter by each launch **channel** that shipped posts or ads that week.
2. Within each channel, break down by **hobby_wedge**.
3. Ask: did signups become `process_created` users? If not, messaging or
   onboarding—not traffic—is the problem.
4. Compare process → run → complete. A wedge that creates processes but never
   runs them needs a different demo than one that never signs up.
5. Check **repeated-run** and **nested-include**. Those are the “understands
   Reckoner” signals from [`marketing-plan.md#early-metrics`](./marketing-plan.md#early-metrics).
6. Ignore vanity visitor counts until a page-view event exists; this board is
   activation-first by design.

## Related

- Taxonomy: [`analytics-taxonomy.md`](./analytics-taxonomy.md)
- Privacy / consent: [`analytics-privacy.md`](./analytics-privacy.md)
- Growth attribution: `src/modules/analytics/growth-attribution.ts`,
  `src/domain/growth-attribution.ts`
- Activation instrumentation (when merged): `src/modules/analytics/activation.ts`
- Beads: METRICS-005 / `reckoner-8dw.5`
