# Reckoner

Consumer app for reusable, nestable **Processes** (hobby workflows first). iOS + web via Expo.

**Product model:** each user has their own private collection of processes, like an Obsidian vault. There are no public process pages or public discovery. Direct sharing with specific people and collaboration on a single process or item are planned (design TBD).

Architecture and working rules: [`AGENTS.md`](./AGENTS.md). Code map: [`docs/feature-map.md`](./docs/feature-map.md) and [`src/README.md`](./src/README.md). Work tracking and product decisions: Beads (`bd`). `.plans/` is a maintainers' local, uncommitted directory and is not present in clones.

Design sketches (feasibility + open decisions, not implemented):

- [`docs/import-from-url.md`](./docs/import-from-url.md) — paste a recipe/craft/instructions link, get a Process

Marketing and growth planning:

- [`docs/marketing-plan.md`](./docs/marketing-plan.md)
- [`docs/growth-beads.md`](./docs/growth-beads.md) (historical; epic `reckoner-8dw` is closed)
- [`docs/monetization.md`](./docs/monetization.md) — freemium model, payment stack, starting price
- [`docs/import-from-url.md`](./docs/import-from-url.md) — URL → Process import sketch
- Early-access landing: `/early-access` (waitlist capture) — [`src/modules/early-access/README.md`](./src/modules/early-access/README.md)

## Quick start

Use **Node 22** (pinned in `.nvmrc`, which CI also uses):

```bash
nvm use
npm install
npx expo run:ios --device
```

That is the canonical way to run the iOS app (also available as `npm start` / `npm run ios`). It builds a native binary and launches on a selected simulator or device. Do **not** use `npx expo start` alone for iOS, and do **not** use Expo Go — the App Store client lags the SDK in this repo. After `.env` changes, re-run `npx expo run:ios --device` (or restart that process) so Metro reloads env. For web: `npm run web`.

Sign in with email/password against **Supabase** when `.env` has keys; otherwise memory auth. Copy [`.env.example`](./.env.example) to `.env`. With `EXPO_PUBLIC_POWERSYNC_URL` plus Supabase env, processes and runs use the shared PowerSync/SQLite adapter; otherwise memory (default in CI). Web needs the PowerSync worker assets under `public/@powersync` — `npm install` / `npm run powersync:web-assets` copies them (Expo/Metro cannot use the package’s default `import.meta.url` workers). PowerSync ops (JWT, publication tables, stream re-deploy, verify checklist): [`src/adapters/powersync/README.md`](./src/adapters/powersync/README.md). Sign in with Apple (iOS): Apple Developer + Supabase Client IDs — [`src/adapters/supabase/README.md`](./src/adapters/supabase/README.md).

```bash
npm test
npm run typecheck
npm run test:db
npm run test:e2e:web
```

`npm test` runs the app tests in `tests/` against the memory/test adapters. It also runs on commit (`npm install` installs the hook). RLS, constraints, guard triggers, and `delete_own_account` are pgTAP tests in `supabase/tests/database/`; `npm run test:db` starts the local stack (Docker + Supabase CLI), applies migrations, and runs them. All check commands: [`docs/verification.md`](./docs/verification.md).

E2E: Playwright drives Expo web (`npm run test:e2e:web`). Maestro covers native (`npm run test:e2e:maestro` — needs the Maestro CLI + simulator). Details in [`e2e/README.md`](./e2e/README.md).

On push and pull request to `main` / `master`, GitHub Actions runs typecheck, unit tests, Playwright, and pgTAP (see [`.github/workflows/tests.yml`](./.github/workflows/tests.yml)).

If Metro crashes with `availableParallelism is not a function`, the process is on an old Node — run `node -v` in that same terminal and `nvm use` (or upgrade Node), then restart.
## Layout

`app/` holds the Expo Router screens and `src/` the application code. Layer overview: [`src/README.md`](./src/README.md). Feature-level lookup: [`docs/feature-map.md`](./docs/feature-map.md). Postgres schema: `supabase/migrations/`. E2E: `e2e/`.

## Next work

Execution queue is **Beads**, not this file. Agent rules and TDD: [`AGENTS.md`](./AGENTS.md).

```bash
bd ready              # unblocked work
bd show reckoner-jt4  # v1 MVP milestone (open)
bd show reckoner-q7c  # open epic: agentic documentation audit
```
