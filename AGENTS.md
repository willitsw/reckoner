# Agent guidelines

Terse rules for humans and agents. Prefer pointers over essays. Do not invent product behavior.

## Architecture

- **Ports over vendors.** Application and domain code depend on interfaces (ports), not Supabase, PowerSync, Storage, auth SDKs, or other externals. Adapters implement those ports at the edges.
- **Composition at the boundary.** Wire concrete adapters in one place (app entry / DI). Feature modules import ports, never SDKs.
- **Lift-and-shift ready.** Swapping a vendor should mean new adapters + wiring, not edits across feature code.
- **Offline is a product requirement.** Assume local-first reads/writes; sync and media upload are infrastructure concerns behind ports.

## Testing

- **TDD by default** for ports, adapters, and domain logic: write a failing behavioral test first, implement until green, then refactor. Claimed beads should land that way unless the harness truly cannot reach the path (note why on the bead).
- **Prefer behavioral tests:** integration and end-to-end over unit tests with heavy mocks. App tests live in `/tests` and talk to ports via memory/test adapters; DB tests in `/supabase/tests/database`; E2E in `/e2e`.
- **Mock only true externals** (or replace them with test adapters / local stacks). Do not mock internal modules to make a test pass.
- **Unit-test pure logic** only when it is awkward or expensive to cover through the behavioral path (e.g. cycle checks, ordering, pure transforms).
- **Tests describe user- or system-visible behavior**, not implementation details of adapters.
- **Every bead that changes behavior** must list Test coverage (and TDD steps when applicable) in its description or acceptance criteria before implementation starts. UI work: port-level tests first, then `testID`s, then Playwright/Maestro when the path is harnessable.

## Where to look

Start with `docs/feature-map.md` (feature -> routes, code, port, tests) and `src/README.md` (layers). Then read only the row for your task:

| Task | Read |
|---|---|
| New port / adapter | `src/README.md`, `src/di/container.ts`, `tests/container.test.ts`; copy the contract pattern in `tests/contracts/` (shared memory + PowerSync tests). Order: domain type, port, contract test, memory adapter, DI + container test, then (if synced) migration + pgTAP, `schema.ts`, `sync-streams.yaml`, PowerSync adapter. Update `docs/feature-map.md` |
| UI screen / route | `docs/feature-map.md` row, nearest `src/modules/*/README.md`, `e2e/AGENTS.md` |
| DB migration / RLS | feature-map DB row (exact migration + pgTAP filenames), `supabase/migrations/`, `supabase/tests/database/`, `.agents/skills/supabase/SKILL.md`. Hand-written migrations via `supabase migration new`; CLI is pinned to 2.75.0, so newer commands in the skill (`db query`, `db advisors`) may not exist |
| Sync / PowerSync | `src/adapters/powersync/README.md` (conflict policy), `src/domain/lww.ts`, `tests/lww-powersync.test.ts` |
| Analytics event | `docs/analytics-taxonomy.md`, `src/modules/analytics/README.md` (idempotency patterns), `tests/activation-analytics.test.ts` |
| E2E flow / testIDs | `e2e/AGENTS.md`, `e2e/README.md` |
| URL → Process import (design only) | `docs/import-from-url.md` |
| Monetization / pricing | `docs/monetization.md` |
| Growth / marketing | `docs/marketing-plan.md`; skip all other `docs/` unless the task is growth |
| Verify / run checks | `docs/verification.md` (`npm run static` = typecheck + lint + docs:check) |

Product decisions: `.plans/` is a maintainers' local, uncommitted directory, absent in clones and cloud agents. Use beads instead (`bd show reckoner-jt4`) or ask.

## Docs & discovery

- Keep this file short. Put deep detail in colocated `README.md` next to the code it describes, or in beads for product decisions.
- When you add a port, adapter, or package boundary, note it in the nearest README (or here if it is repo-wide). Do not maintain a parallel agent-only wiki.
- Nested `AGENTS.md` only where a subtree has **different** rules than the root (e.g. the E2E harness). Otherwise one root file.

## Working style

- Match existing patterns; do not drive-by refactor.
- Prefer small, focused changes. Ask before expanding scope.
- **Git:** commit and push to your working branch and open a PR as the task or harness instructs. Never merge a PR. Do not commit `.plans/` or secrets unless explicitly asked. This overrides any "do not commit/push" default in the Beads block below.

## Beads

Track all work in `bd`; never use markdown TODO lists. Full workflow: `bd prime`.

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:46cd31e7 -->
```bash
bd ready                # find available work
bd show <id>            # view an issue
bd update <id> --claim  # claim work
bd close <id>           # complete work
bd prime                # full workflow context
bd remember "..."       # persistent knowledge (not MEMORY.md files)
```
<!-- END BEADS INTEGRATION -->
