# src/

Application code. Expo Router screens in `/app` stay thin and call into modules + ports.

| Path | Role |
|------|------|
| `domain/` | Pure types and logic (no I/O) |
| `ports/` | Interfaces features depend on (`processes`, `runs`, `media`, `mediaUploadQueue`, `entitlement`, `analytics`, `growthAttribution`, `earlyAccess`, `sharedTemplate`) |
| `adapters/` | Vendor / infra implementations (`supabase/` = auth including native Apple IdToken, password recovery, account profile, Storage media — see `supabase/README.md` for Apple dashboard setup; `powersync/` = offline SQLite sync for processes/runs when env configured; `local/` = offline profile cache + growth attribution handoff; `expo/` = biometric app lock; `memory/` = test/dev doubles including the media upload queue, always-free entitlement, analytics no-op/console/memory, growth attribution, and shared-template snapshots). Feature modules import ports only. Postgres schema lives in `/supabase/migrations/`. |
| `di/` | Composition root — wire adapters once. Processes/runs use PowerSync when configured; app `media` stays memory; `mediaUploadQueue` drains through `createOnlineMediaRepository` when Supabase is set. Auth sign-out and account delete wipe local library via `clearLocal`. Entitlements default to always-free. Analytics defaults to no-op (`EXPO_PUBLIC_ANALYTICS_CONSOLE=1` → console). `growthAttribution` is device-local AsyncStorage for landing→app UTM/hobby handoff. Activation ledger is session-local for METRICS-003 first-flags. When `EXPO_PUBLIC_E2E=1`, installs `window.__reckonerE2E` (`e2e-online-seam.ts`) so Playwright can override online and drain the queue without mocking feature modules. |
| `modules/` | Feature UI helpers and screens' logic (`account/` wipe-on-sign-out and wipe-on-delete, `auth/app-lock-gate` = Face ID gate over BiometricPort, `auth/oauth-providers` = which SSO buttons to show, `billing/` = `assertEntitlement` + create-process gate, `analytics/` = typed track helper + METRICS-003 activation instrumentation (sign-in / process / step / include / run) and growth-attribution handoff identify; offline events drop until a vendor adapter queues — see `analytics/README.md`, `process/` step order, include picker, image media strip + pending upload indicator via `MediaUploadQueue`, audio strip via `MediaRepository.attachAudio` (no queue yet), run view) |
| `dev/` | Opt-in seed helpers: launch niche templates (photography / cycling / 3D printing) and fuller `__DEV__` demo library. See `dev/README.md`. |

See root `AGENTS.md`: ports over vendors; mock only externals in tests. App-level tests live in `/tests` and talk to ports. Database tests live in `/supabase/tests/database`.
