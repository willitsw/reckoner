# Dev seed helpers

Curated process content for local demos and launch niches. Everything here seeds
through `ProcessRepository` (ports over vendors) as **real, editable library
rows** — not marketplace stubs.

## Decision: importable starters, not auto-seed / not marketplace

| Path | What it does | Who uses it |
|------|----------------|-------------|
| `seedLaunchTemplates` | Photography, cycling, 3D printing into a private library (GROWTH-004) | Future onboarding CTA; tests |
| `seedDemoLibrary` | Launch niches + extra hobby samples | `__DEV__` "Load sample processes" |
| `npm run seed:dev` | Auth demo user only (no processes) | Local Supabase login |

**Not auto-seeded** for new production accounts (open question #26 / reckoner-gq3).

## Launch templates (`launch-templates.ts`)

Aligned with `docs/marketing-plan.md`:

1. **Camera body check** — nested sub-routine.
2. **Camera bag pack-out** — includes the body check (nesting demo).
3. **Bike tune-up** — pre-ride checklist before a long ride.
4. **3D printer maintenance** — between-print maintenance.

Primary workflows are pinned so re-runs are one tap away.

## Files

| File | Role |
|------|------|
| `process-seed.ts` | Shared `ProcessSpec` → port seeding |
| `launch-templates.ts` | Launch niche specs + `seedLaunchTemplates` |
| `demo-library.ts` | Full DEV library + `seedDemoLibrary` |
| `demo-credentials.ts` | Fixed local login for `seed:dev` |
| `seed-demo-asset.ts` | `seedDemoAsset`: imports the GROWTH-003 seed through `ProcessRepository`, optional run replay |
| `demo-asset/pack-camera-bag.seed.json` | Seed data for the demo asset (see [`docs/demo-asset.md`](../../docs/demo-asset.md)) |

Tests: `tests/launch-templates.test.ts`, `tests/demo-library.test.ts`, `tests/demo-asset.test.ts`. The demo asset seed is used only by its test and docs; no app code or npm script calls it.
