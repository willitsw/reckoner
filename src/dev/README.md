# Dev seed helpers

Curated process content for local demos and launch niches. Everything here seeds
through `ProcessRepository` (ports over vendors) as **real, editable library
rows** — not marketplace stubs.

## Decision: importable starters, not auto-seed / not marketplace

| Path | What it does | Who uses it |
|------|----------------|-------------|
| `seedLaunchTemplates` | Photography, cycling, 3D printing into a private library (GROWTH-004) | Future onboarding CTA; tests |
| `seedOfficialSharedTemplates` | Same niches as **public** Reckoner snapshots (`/t/...`) | Memory DI + tests; SQL seed optional |
| `seedDemoLibrary` | Launch niches + extra hobby samples | `__DEV__` "Load sample processes" |
| `npm run seed:dev` | Auth demo user only (no processes) | Local Supabase login |

**Not auto-seeded** for new production accounts (open question #26 / reckoner-gq3).
Official **public** pages are GROWTH-007 (`reckoner-8dw.16`) — see
`official-shared-templates.ts` and `supabase/seed/official_shared_templates.sql`.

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
| `official-shared-templates.ts` | Official public slugs + `seedOfficialSharedTemplates` |
| `demo-library.ts` | Full DEV library + `seedDemoLibrary` |
| `demo-credentials.ts` | Fixed local login for `seed:dev` |

## Official public slugs

| Category | Slug | URL |
|----------|------|-----|
| photography | `camera-bag-pack-out` | `/t/photography/camera-bag-pack-out` |
| cycling | `bike-tune-up` | `/t/cycling/bike-tune-up` |
| 3d_printing | `printer-maintenance` | `/t/3d-printing/printer-maintenance` |

Attribution: `Reckoner`. Memory adapter is seeded from DI; regenerate DB SQL with
`npx tsx scripts/generate-official-shared-templates-sql.ts > supabase/seed/official_shared_templates.sql`.
