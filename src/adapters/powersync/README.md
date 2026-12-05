# PowerSync adapters

Local-first SQLite via PowerSync. Feature modules stay on ports; this folder is the vendor edge.

| File | Role |
|------|------|
| `schema.ts` | Shared `AppSchema` (profiles, processes, steps, media_assets, runs, run_checks) |
| `connector.ts` | `fetchCredentials` + `uploadData` (Supabase JWT / PostgREST) |
| `process-repository.ts` | `ProcessRepository` over local PowerSync SQLite |
| `run-repository.ts` | `RunRepository` over the same DB |
| `apply-pulled-process.ts` | App-level LWW apply for a pulled `processes` row (`updated_at`) |
| `database*.ts` | Platform DB openers (native op-sqlite, web WASQLite) |
| `web-workers.ts` | Static `/@powersync/worker.js` paths for Expo web (Metro cannot use `import.meta.url`) |
| `sync-streams.yaml` | Streams to deploy on the PowerSync instance |

## Expo web workers

Opening `@powersync/web` under Expo/Metro without custom workers throws `Failed to construct 'URL': Invalid base URL` (default worker uses `import.meta.url`). Fix:

1. `npm run powersync:web-assets` (also runs from `prepare`) copies workers into `public/@powersync/`.
2. `database.platform.web.ts` passes those URLs via `webPowerSyncWorkerOptions()`.
3. `metro.config.js` adds the `react-native-web` package-export condition and empties the cross-platform PowerSync package.

## Conflict policy (LWW)

v1 is **last-write-wins** by client-set `updated_at` (ISO text). Domain helpers: `src/domain/lww.ts` (`decideLww`, `winsByUpdatedAt`). Equal timestamps keep local.

- Scope: app-level LWW (`applyPulledProcess`) covers `processes` rows only. `steps` sync per row; a reorder is one `updateStep({ position })` per moved step (jitter in `src/domain/rank.ts`) and does not bump `processes.updated_at`. Uploads (`connector.ts`) are plain PostgREST upserts/patches with no app-level LWW. No automated cross-device step-merge test exists yet.
- Live sync: PowerSync’s op clock merges rows; adapters always stamp `updated_at` on local writes.
- App-level / tests: `applyPulledProcess` applies a fake or observed pull only when remote `updated_at` is strictly newer; repository reads then reflect that row.
- **Updated-elsewhere toast:** deferred — process/run editors reload on focus only; no live row watch or toast surface yet. Suggested copy: `UPDATED_ELSEWHERE_NOTICE` in `src/domain/lww.ts`.

## DI

`getContainer()` selects the PowerSync process adapter when `EXPO_PUBLIC_POWERSYNC_URL` and Supabase env are set; otherwise memory (tests/CI).

## Auth / JWT

`createSupabasePowerSyncConnector.fetchCredentials` reads the Supabase session and passes `session.access_token` to PowerSync as `credentials.token` (endpoint = `EXPO_PUBLIC_POWERSYNC_URL`).

PowerSync must accept that Supabase JWT:

- Use the JWKS / JWT secret from the **linked** Supabase project (dashboard link usually wires this).
- Expected JWT audience is typically `authenticated` (Supabase Auth default for signed-in users).

Without a signed-in session, the connector throws `Sign in before connecting PowerSync.`

## Published tables

Owner-scoped Sync Streams (`sync-streams.yaml`) cover these six Postgres tables — they must be in the PowerSync publication / logical replication set:

1. `profiles`
2. `processes`
3. `steps`
4. `media_assets`
5. `runs`
6. `run_checks`

## Infra (verify)

Linking, publication, and streams should already be in place on the PowerSync project. Confirm rather than recreate:

1. **PowerSync ↔ Supabase** — project still linked to the correct Supabase Postgres.
2. **Publication** — the six tables above appear in the replication / publication set.
3. **Streams** — deployed Sync Streams match `sync-streams.yaml` (`user_data`, `auto_subscribe: true`, `auth.user_id()` filters).
4. **JWT** — PowerSync validates Supabase access tokens (JWKS/JWT secret + audience, usually `authenticated`).
5. **App env** — `.env` has `EXPO_PUBLIC_POWERSYNC_URL` (instance URL) plus Supabase URL/anon key.

### Re-deploy streams if the dashboard drifts

1. Open the PowerSync project → Sync Streams (or equivalent editor).
2. Replace the deployed definition with the contents of `src/adapters/powersync/sync-streams.yaml`.
3. Deploy / save, then confirm the six queries and `auto_subscribe: true` match the file.

Do not invent or commit secrets; operators copy values from the PowerSync and Supabase dashboards into local `.env` only.

### Operator verification checklist

Tick locally after a signed-in run (this repo does not assert live dashboard state):

- [ ] `EXPO_PUBLIC_POWERSYNC_URL` is set in `.env` to the PowerSync instance URL
- [ ] Deployed Sync Streams match `src/adapters/powersync/sync-streams.yaml`
- [ ] Publication includes: `profiles`, `processes`, `steps`, `media_assets`, `runs`, `run_checks`
- [ ] Signed-in app connects without `Sign in before connecting PowerSync.`

Contract tests use `@powersync/node` + a temp SQLite file (no cloud). LWW behavioral tests: `tests/lww-powersync.test.ts` (includes step-reorder vs process-row LWW and a simulated remote step pull).
