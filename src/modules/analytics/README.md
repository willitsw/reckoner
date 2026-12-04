# Analytics modules

Typed helpers over `AnalyticsPort`. Event names and required properties:
[`docs/analytics-taxonomy.md`](../../../docs/analytics-taxonomy.md). Privacy:
[`docs/analytics-privacy.md`](../../../docs/analytics-privacy.md).

| File | Role |
| --- | --- |
| `track-event.ts` | Typed `trackAnalyticsEvent` |
| `common-props.ts` | Shared account-gated properties |
| `activation-ledger.ts` | Session-local first-flag claims |
| `activation.ts` | METRICS-003 activation use-cases |

## Offline behavior (METRICS-003)

**Choice: drop intentionally** until a vendor adapter exists.

- Default DI adapter is no-op; `EXPO_PUBLIC_ANALYTICS_CONSOLE=1` logs locally.
- Neither queues durable offline delivery. Feature code still calls `track` so a
  future vendor adapter can queue/flush without call-site changes.
- Do not invent a second offline queue in feature modules.

When adopting a vendor, document queue vs drop in the adapter README and update
this section.
