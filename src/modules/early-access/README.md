# Early-access waitlist (GROWTH-001)

This directory holds only this README; there is no code here. The code lives in `app/early-access.tsx` (screen), `src/domain/early-access.ts` and `src/domain/growth-attribution.ts` (pure logic), `src/modules/analytics/growth-attribution.ts` (submit + attribution), `src/ports/early-access-signup.ts` with `src/adapters/http/` and `src/adapters/memory/` (adapters). Tests: `tests/early-access-signup.test.ts`, `tests/growth-attribution.test.ts`.

Public landing route: `/early-access` (Expo Router web). Collects email, primary
hobby, and the recurring checklist the visitor wants. Captures optional
`source` / `utm_*` query params for METRICS-004 (`reckoner-8dw.4`).

## Ports over vendors

| Piece | Role |
|-------|------|
| `src/ports/early-access-signup.ts` | `EarlyAccessSignupPort` |
| `src/adapters/memory/early-access-signup.ts` | Tests / local UI without an API URL |
| `src/adapters/http/early-access-signup.ts` | Browser POST to the submit URL |
| `scripts/lib/early-access-jsonl.ts` | Append-only JSONL used by the in-repo API (Node-only) |
| `scripts/early-access-api.ts` | Thin Node HTTP server |

Composition is in `src/di/container.ts`: when
`EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL` is set, the app uses the HTTP adapter;
otherwise memory (UI still works; submissions stay in-process only).

## Run the in-repo API

```bash
npx tsx scripts/early-access-api.ts
# → http://localhost:8787/api/early-access
# writes data/early-access-signups.jsonl (gitignored)
```

In `.env`:

```bash
EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL=http://localhost:8787/api/early-access
```

Then `npm run web` and open `/early-access?utm_source=reddit&utm_campaign=bike`.

Optional env for the API process:

- `EARLY_ACCESS_API_PORT` (default `8787`)
- `EARLY_ACCESS_SIGNUPS_PATH` (default `data/early-access-signups.jsonl`)

## Attribution (METRICS-004 / reckoner-8dw.4)

Landing reads `source`, `utm_source`, `utm_medium`, `utm_campaign`, and
`utm_content` from the URL and stores them on each waitlist submission.
Missing channel is stored as `source: "unknown"` — never as an error.

On submit, `submitEarlyAccessWithAttribution`:

1. Emits `landing_signup_submitted` / `landing_signup_completed` via
   `AnalyticsPort` with privacy-conscious props (`hobby_wedge`, truncated UTM
   tokens or `"unknown"`). Email and free-text checklist answers are **not**
   analytics properties.
2. Persists a device-local handoff snapshot (`GrowthAttributionPort` /
   AsyncStorage) so `attachStoredGrowthAttribution` can `identify` the user
   after sign-in and join activation events by channel/hobby.
3. Keeps waitlist rows groupable with `groupSignupsByChannelAndHobby`.

Domain helpers live in `src/domain/growth-attribution.ts`.

## Privacy copy (METRICS-006)

The form shows a short note (`early-access-privacy`): waitlist fields are for
beta contact; structured hobby / source tags may appear in product metrics; the
free-text checklist answer is research-only and must not appear in analytics
event payloads. Full policy:
[`docs/analytics-privacy.md`](../../../docs/analytics-privacy.md).

## Out-of-band alternative

Any HTTPS endpoint that accepts the same JSON body can be used by setting
`EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL`. Keep the port boundary; do not call a
vendor SDK from the landing screen.
