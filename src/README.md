# src/

Application code. Expo Router screens in `/app` stay thin and call into modules + ports. Feature code gets ports from `getContainer()` (`src/di/container.ts`); it does not import `src/adapters/*` directly.

For feature-level lookup (routes, code, tests, migrations per feature) use [`docs/feature-map.md`](../docs/feature-map.md). This file is the per-layer overview only.

## domain/

Pure types and logic, no I/O: `types.ts`, `rank.ts`, `include.ts` (cycle checks), `lww.ts`, `run.ts`, `url.ts`, `process-title.ts`, `display-name.ts`, `early-access.ts`, `growth-attribution.ts`, `activation-dashboard.ts`.

## ports/

Interfaces features depend on. File -> `AppContainer` key:

- `account.ts` -> `account`
- `analytics.ts` -> `analytics`
- `auth.ts` -> `auth`
- `biometric.ts` -> `biometrics`
- `early-access-signup.ts` -> `earlyAccess`
- `entitlement.ts` -> `entitlements`
- `growth-attribution.ts` -> `growthAttribution`
- `media-repository.ts` -> `media`
- `media-upload-queue.ts` -> `mediaUploadQueue`
- `process-repository.ts` -> `processes`
- `run-repository.ts` -> `runs`

## adapters/

Vendor and infra implementations. Postgres schema lives in `/supabase/migrations/`.

- `memory/` - in-process doubles; the default with no env, in CI and in E2E. Includes the media upload queue and always-free entitlements.
- `supabase/` - auth (incl. native Apple), password recovery, account, Storage media. See [`adapters/supabase/README.md`](./adapters/supabase/README.md).
- `powersync/` - offline SQLite sync for processes and runs when configured. See [`adapters/powersync/README.md`](./adapters/powersync/README.md).
- `local/` - AsyncStorage: account cache, growth-attribution handoff.
- `expo/` - biometric app lock.
- `http/` - early-access waitlist submit.

## di/

Composition root: wire adapters once.

- `container.ts` - `getContainer()` and the env switches (table in `docs/feature-map.md`).
- `e2e-online-seam.ts` - with `EXPO_PUBLIC_E2E=1`, installs `window.__reckonerE2E` so Playwright can override online and drain the upload queue without mocking feature modules.

## modules/

Feature logic and screen helpers, grouped by feature. Modules with a README: `analytics/`, `early-access/`, `process/`.

- `account/` - wipe local data on sign-out and account delete.
- `analytics/` - typed `track` helper, activation instrumentation, growth-attribution handoff.
- `auth/` - session context, app-lock gate (over `BiometricPort`), OAuth provider list.
- `billing/` - entitlement assertion and create-process gate.
- `early-access/` - README only, no code (see its README for where the code lives).
- `process/` - step order, include picker, media/audio strips, run view helpers.

## dev/

Opt-in seed helpers (launch templates, demo library, demo asset). Never auto-seeded. See [`dev/README.md`](./dev/README.md).

## Tests

App-level tests live in `/tests` and talk to ports through memory/test adapters; database tests in `/supabase/tests/database`; E2E in `/e2e`. Rules: root `AGENTS.md`. Commands: `docs/verification.md`.
