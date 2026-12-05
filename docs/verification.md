# Verifying a change

Pick the row for what you touched; run everything in that row. CI (`.github/workflows/tests.yml`) runs `typecheck`, `docs:check`, `test`, `test:e2e:web` and `test:db` on every push/PR to `main`/`master`.

| You changed | Run | Also |
|-------------|-----|------|
| Markdown, doc paths | `npm run docs:check` | |
| Lint / format only | `npm run lint` | `npm run lint:fix` to apply |
| `src/domain`, `src/ports`, `src/modules`, `src/adapters/memory`, `src/di` | `npm run static && npm test` | Port behavior goes in `tests/` via memory adapters (see `AGENTS.md` Testing) |
| `src/adapters/powersync`, `src/adapters/supabase` | `npm run typecheck && npm test` | Contract tests in `tests/contracts/` run PowerSync against `@powersync/node`; real Supabase is not exercised |
| `supabase/migrations`, `supabase/tests` | `npm run test:db` | Needs Docker. Also `npm test` if a port or adapter shape changed |
| `app/` screens, `testID`s, shared UI | `npm run typecheck && npm test && npm run test:e2e:web` | Keep `testID`s in sync with `e2e/maestro/` flows |
| Native-only paths (`src/adapters/expo`, biometrics, camera, audio, Apple sign-in) | `npm run typecheck && npm test` | `npm run test:e2e:maestro` on a simulator/device; cannot run in cloud agents |
| `scripts/`, `tsconfig*` | `npm run typecheck` | `tsc -p scripts` is part of typecheck |
| `.github/`, `.githooks/` | `npm run typecheck && npm test && npm run docs:check` | Push and read the Actions run; hooks only apply after `npm install` copies them |

## What a cloud agent can run

| Gate | Cloud agent | Notes |
|------|-------------|-------|
| `npm run typecheck` | Yes | ~6 s |
| `npm run docs:check` | Yes | <1 s |
| `npm test` | Yes | ~12 s. Needs `public/@powersync/` (made by `npm ci`/`prepare`; after `npm install --ignore-scripts` run `npm run powersync:web-assets`) |
| `npm run test:e2e:web` | Yes (after browser install) | One-time: `npx playwright install --with-deps chromium`. Then `npm run test:e2e:web`. CI does the same. |
| `npm run test:db` | No | Needs Docker (absent on the base VM). Leave to CI |
| `npm run test:e2e:maestro` | No | Needs Maestro CLI and an iOS simulator/device. Not run in CI either |

Static checks: `npm run typecheck` (tsc), `npm run lint` (Biome lint+format), `npm run docs:check`. Combined: `npm run static`.

## Supabase CLI pin

The CLI is pinned to 3.5.0 (`package.json`, `tests.yml`), which covers skill-documented commands like `db query` / `db advisors`. There is no Claude Code MCP config; `.cursor/mcp.json` is Cursor-only.

## Beads (`bd`) on a fresh VM

`bd` is not installed on fresh cloud VMs. Until it is, the `bd ...` commands in `.cursor/hooks.json`, `.claude/settings.json` and `.codex/hooks.json` fail with exit 127 (`bd: not found`) and the session simply starts without the `bd prime` context. They do not block the agent.

```bash
# install bd (see https://github.com/gastownhall/beads), then:
export PATH="$HOME/.local/bin:$PATH"   # where the installer puts it
cd <repo>
bd bootstrap --yes                     # clones/restores the local Dolt DB, never deletes issues
git config beads.role maintainer       # silences bd's "beads.role not configured" warning
bd ready
```

Do not edit the `bd` hook commands to guard against a missing binary: `bd setup <tool> --check` then reports the hooks as not installed and a re-run overwrites them.

Memories (`bd memories`) live in the Dolt DB, not git, and are injected into every `bd prime`. Prune ones that name closed beads or old test counts: `npm run memories:check` (advisory; needs local `bd`).

## Commit and PR

`.githooks/pre-commit` runs `npm run docs:check` then `npm test`. `npm install` / `prepare` runs `scripts/install-git-hooks.sh`, which sets `core.hooksPath=.githooks` when unset so edits apply without a re-copy. If `core.hooksPath` is already set (some cloud VMs), it falls back to copying into `.git/hooks`. The PR template asks for the bead id and test coverage.
