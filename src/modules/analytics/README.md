# Analytics modules

## Purpose

Typed helpers over `AnalyticsPort`: activation instrumentation (METRICS-003) and growth-attribution handoff (METRICS-004). Event names and required properties: [`docs/analytics-taxonomy.md`](../../../docs/analytics-taxonomy.md). Privacy: [`docs/analytics-privacy.md`](../../../docs/analytics-privacy.md).

## Ports used

`AnalyticsPort`, `GrowthAttributionPort`, `EarlyAccessSignupPort`. Reached through `getContainer()` (`analytics`, `growthAttribution`, `earlyAccess`, `activationLedger`).

## Key files

- `track-event.ts` - typed `trackAnalyticsEvent`
- `common-props.ts` - shared account-gated properties (`accountEventProps`)
- `activation-ledger.ts` - session-local first-flag claims
- `activation.ts` - activation use-cases (sign-in, process, step, include, run events)
- `growth-attribution.ts` - `submitEarlyAccessWithAttribution`, `attachStoredGrowthAttribution`
- `anonymous-id.ts` - stable opaque pre-auth id (`getOrCreateAnonymousId`)

## Tests

`tests/analytics.test.ts`, `tests/activation-analytics.test.ts`, `tests/growth-attribution.test.ts`.

## Gotchas

Idempotency: fire events from use-case helpers on a successful user action, never from render/focus. Patterns: early returns in `activation.ts`; session `importLedger` in `src/modules/shared-template/import-public-template.ts`. Call-site example: `createProcessWithAnalytics` in `app/(tabs)/index.tsx`.

Offline behavior (METRICS-003):

**Choice: drop intentionally** until a vendor adapter exists.

- Default DI adapter is no-op; `EXPO_PUBLIC_ANALYTICS_CONSOLE=1` logs locally.
- Neither queues durable offline delivery. Feature code still calls `track` so a
  future vendor adapter can queue/flush without call-site changes.
- Do not invent a second offline queue in feature modules.

When adopting a vendor, document queue vs drop in the adapter README and update
this section.
