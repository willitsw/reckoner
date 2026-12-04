# Template-sharing loop (GROWTH-007)

Product design for turning useful processes into acquisition assets. Maps to
bead `reckoner-8dw.13`. Implementation is **out of scope** here; follow-on
work lives under a sharing port (see [Follow-on beads](#follow-on-beads)).

Related:

- Growth backlog: [`growth-beads.md`](./growth-beads.md#growth-007-design-the-template-sharing-loop)
- Growth loops: [`marketing-plan.md`](./marketing-plan.md#growth-loops-to-build-toward)
- Events: [`analytics-taxonomy.md`](./analytics-taxonomy.md) (`template_viewed`,
  `template_imported`)
- Privacy: [`analytics-privacy.md`](./analytics-privacy.md)
- Launch seeds (private import today): [`src/dev/launch-templates.ts`](../src/dev/launch-templates.ts)
- Community copy drafts: [`community-posts/`](./community-posts/)

## Goal

A visitor finds a public process page (community post, search, or shared link),
understands the workflow without signing in, then imports an editable copy into
their Reckoner library. Import is measurable. Private library content, runs, and
account identity never leak onto the public page.

## Core decision: publish snapshot, not live library share

**v1 sharing publishes an explicit public snapshot.** Editing the author's
private process does not change the public page until they republish.

| Option | Chosen? | Why |
| --- | --- | --- |
| **Publish snapshot** | **Yes** | Matches "template" semantics; accidental note/URL/media changes stay private until republish; stable URLs for posts and SEO; import is a deep copy. |
| Live share of `processes` / `steps` rows | No (v1) | Owner-scoped RLS today; live share would widen `private.can_read_process` and risk exposing fields the author forgot were public. Nesting "stays live" is for **owned** includes, not acquisition pages. |
| Marketplace / paid templates | No | Launch seeds already chose importable starters, not a marketplace (`launch-templates.ts`). |

Republish creates a new snapshot version (or replaces the public payload while
keeping the same public id + slug). Importers already holding a copy are
**not** auto-updated (they own editable processes).

### Nested includes at publish time

When the root process includes children, the publish action **inlines a
snapshot of the include tree** the author selects (default: full reachable
tree they own). The public page and the import payload are self-contained:

- Viewers see nested structure without needing each child to be separately
  public.
- Importers get nestable processes in their library (same shape as launch
  seeds: parent + child rows + `child_process_id` edges).
- Cross-owner includes are out of scope for v1; publish fails or omits edges
  the author cannot read.

## Public shared process page

### URL and discoverability

Search- and post-friendly paths:

```text
/t/{category}/{slug}
```

Examples:

- `/t/photography/camera-bag-pack-out`
- `/t/cycling/bike-tune-up`
- `/t/3d-printing/printer-maintenance`

Rules:

- `category` is an allowlisted hobby wedge (same enum family as
  `template_category` in the taxonomy).
- `slug` is stable, human-readable, unique within category; changing title does
  not silently break links — slug changes are an explicit republish/redirect
  step.
- Official Reckoner seeds may use a reserved creator namespace or `source =
  reckoner` without requiring a user profile page.
- Pages must be crawlable HTML (SSR, SSG, or equivalent) with title,
  description, and Open Graph tags so community posts and search work. Do not
  rely on a signed-in SPA shell for the public payload.

### What the page shows

One composition: brand + template, not a dashboard.

| Block | Content |
| --- | --- |
| Brand | Reckoner name / mark (hero-level enough that the page is not generic checklist spam) |
| Title | Public template title |
| Attribution | Creator display name (or "Reckoner" for official seeds) |
| Short description | Public summary (see field matrix) |
| Nested outline | Steps in order; headings/notes/actions; nested includes shown as expandable sections or indented sublists |
| Meta | Category, published/updated date, optional "includes N nested routines" |
| CTA | Signed-out: **Import to Reckoner** → account / early-access handoff that resumes import. Signed-in: **Import to my library**. Secondary: share link / copy URL for posters |

Optional later (not required for loop v1): related templates in the same
category, import count as a coarse social proof number (never show other
users' identities).

### What the page never shows

- Runs, checkmarks, completion history, or "start again" state
- The author's private library, pins, archive flags, or other processes
- Account email, auth user id, or billing plan
- Analytics payloads or internal opaque ids in visible copy (ids may exist in
  page metadata for instrumentation only)
- Media by default (see field matrix)
- Other users' imports or comments (no social feed in v1)

## Public vs private fields

Authoring remains on private `processes` / `steps` / `media_assets` /
`runs`. The public snapshot copies only allowed fields at publish time.

| Source field | Public snapshot? | Notes |
| --- | --- | --- |
| Process `title` | **Yes** | Required. Becomes page `<title>` / OG title. |
| Process `notes` | **Review at publish** | Default **include** in snapshot after an explicit publish confirmation that shows the notes text. Authors who want a different public blurb can edit notes before publish or (follow-on) set a dedicated `public_summary`. |
| Step `body`, `kind`, `optional`, `position` | **Yes** | Core checklist. |
| Step `notes` | **Review at publish** | Default **include** — tips often live here; confirmation UI must show them. |
| Step `url` | **Review at publish** | Default **include** with confirmation. Useful manuals; risk of personal links — author must see the list. |
| Include edges (`child_process_id`) | **Yes (inlined)** | Snapshot nested processes; do not expose live foreign keys into private rows. |
| Media (images/audio) | **No in v1** | Personal gear photos and home/workshop audio are high-leak risk. Cover image opt-in is a later bead. |
| Runs / run_checks | **Never** | Private execution data. |
| `pinned_at` / `archived_at` / `deleted_at` | **Never** | Library UX only. |
| `owner_id` / emails | **Never on page** | Snapshot may store opaque `publisher_user_id` for server authz and metrics joins only. |
| Profile `display_name` | **Yes (attribution)** | Snapshot a string at publish time so later renames do not rewrite history silently; live name may refresh on republish. |

**Publish confirmation** is a product requirement: show the exact title, notes,
step bodies/notes/URLs, and nested titles that will go public. No silent
"share link" that exposes the live private row.

## Copy / import flow

```text
Community post / search / shared URL
        │
        ▼
 Public page  ──template_viewed (pre_auth OK)──►
        │
        ├─ Signed out ──► Sign in / early access ──► resume import intent
        │
        └─ Signed in ──► Import snapshot ──► private Process graph
                              │
                              ├─ template_imported (account)
                              └─ process_created (source=template_import)
                                        per root (and children as needed)
```

### Behavior

1. **View** loads only the public snapshot. Fire `template_viewed` with
   `template_id`, `template_category`, `has_nested_include`, `surface=
   public_template` (see taxonomy). Allowed before sign-in.
2. **Import intent** for signed-out visitors is stored across the auth handoff
   (deep link, cookie, or query token carrying opaque `template_id` — never
   the checklist body in the query string).
3. **Import** (signed-in) deep-copies the snapshot into the importer's library
   through `ProcessRepository` (or a dedicated import helper that only talks to
   ports). Resulting rows are normal editable processes owned by the importer.
4. Fire **`template_imported`** once per successful import action with
   `template_id`, `template_category`, `resulting_process_id` (root),
   `has_nested_include`. Also fire `process_created` with
   `source=template_import` for created roots (and children if the taxonomy
   treats them as created processes — prefer one `template_imported` plus
   `process_created` per created process id without user-authored titles in
   properties).
5. **No live sync** back to the publisher. Attribution is informational.

### Official seed templates

Curated launch specs (`LAUNCH_TEMPLATES`) are published as official Reckoner
snapshots with stable slugs (`src/dev/official-shared-templates.ts`):

| Category | Slug | Path |
| --- | --- | --- |
| photography | `camera-bag-pack-out` | `/t/photography/camera-bag-pack-out` |
| cycling | `bike-tune-up` | `/t/cycling/bike-tune-up` |
| 3d_printing | `printer-maintenance` | `/t/3d-printing/printer-maintenance` |

Attribution `source=Reckoner` / `attributionName` **Reckoner**. Community post
drafts link these paths as the primary CTA (early-access remains fallback).
Offline: `seedOfficialSharedTemplates` on the memory adapter (wired in DI).
Optional DB: `supabase/seed/official_shared_templates.sql`.

## Creator attribution

| Rule | Detail |
| --- | --- |
| Display | Public page shows **display name** (or "Reckoner" for official seeds). |
| Snapshot | Store `attribution_name` on the public template at publish/import time. |
| Importer library | Optional subtitle or provenance field: "Imported from {attribution_name}" — must not block editing or imply the publisher can revoke the copy. |
| Not shown | Email, auth ids, follower counts, private profile fields. |
| Nesting credit | v1 credits the **root publisher** only. Multi-creator nested credit is later. |
| Unpublish | Removes or soft-hides the public page; does not delete importers' copies. Attribution strings already copied may remain on their processes. |

## Analytics (acceptance)

| Event | When | Gate |
| --- | --- | --- |
| `template_viewed` | Public page render (meaningful view, not prefetch spam) | `pre_auth` allowed |
| `template_imported` | Successful import into a signed-in library | `account` |

Hard privacy rules from the taxonomy still apply: **no** titles, step bodies,
notes, or URLs in event properties. Use opaque `template_id` and allowlisted
`template_category` only.

## Architecture notes (for implementers)

Align with repo rules: **ports over vendors**, composition at the boundary.

Suggested port (name flexible): `SharedTemplatePort` / sharing repository under
`src/ports/`:

- `getBySlug(category, slug)` → public DTO (anon-readable)
- `listPublic({ category, query })` → search/browse
- `publishFromProcess(processId, options)` → snapshot + slug (authz: owner)
- `unpublish(templateId)` / `republish(...)`
- `importToLibrary(templateId, ownerId)` → `{ rootProcessId, processIds }`

Adapters: memory (tests/TDD), then Supabase (or static seed JSON for official
templates first). **Do not** grant anon `SELECT` on private `processes`. Prefer
dedicated `shared_templates` (and nested payload JSON/tables) with RLS that
allows public read of `status = published` only. Schema comment in
`init_data_model.sql` already anticipates widening access helpers later —
snapshots avoid widening live row reads.

Web public route can live beside `app/early-access.tsx` as a thin screen that
calls the port. App import CTA uses the same port after auth.

### Test coverage (when implementing)

- Behavioral tests: memory adapter publish → public get omits private fields;
  import creates editable owned processes; nested include graph preserved.
- Analytics: import path emits `template_imported` once; view emits
  `template_viewed` without user content properties.
- DB: anon can read published snapshots only; cannot read owner processes/runs.
- E2E: public page view + signed-in import when harness allows.

## Community posts and SEO

| Need | Design support |
| --- | --- |
| Useful-template-first posts | Posts link to `/t/{category}/{slug}` as the primary URL; `/early-access` remains a secondary fallback |
| Search-friendly pages | Stable slugs, real HTML title/description, indexable step outline text |
| Social previews | OG title = template title; OG description = public summary; brand image — no private media |
| Niche wedges | Category segment in the path matches photography / cycling / 3d_printing launch wedges |

Update [`community-posts/`](./community-posts/) CTAs when the first official
slugs are live.

## Non-goals (v1)

- Live collaborative editing of a shared process
- Comments, ratings, or follow graphs
- Paid template marketplace
- Auto-updating importers when the publisher republishes
- Public media gallery
- Widening RLS so anon can read live `processes` rows

## Follow-on beads

Filed under epic `reckoner-8dw` (discovered from `reckoner-8dw.13`):

| Bead | Work |
| --- | --- |
| `reckoner-8dw.14` | SharedTemplate port + memory adapter (TDD in `/tests`) |
| `reckoner-8dw.15` | Public snapshot schema + RLS (pgTAP; no anon live `processes` reads) |
| `reckoner-8dw.16` | Official launch templates → public slugs; update community post CTAs |
| `reckoner-8dw.17` | Public `/t/{category}/{slug}` page + SEO/OG + `template_viewed` |
| `reckoner-8dw.18` | Import + auth resume + `template_imported` / `process_created` |
| `reckoner-8dw.19` | In-app publish confirmation UI (after seeds prove the loop) |

## Acceptance mapping

| Criterion | Design answer |
| --- | --- |
| Shared templates viewable without exposing private user content | Snapshot + field matrix + publish confirmation; runs/media/email never public in v1 |
| Import measurable by `template_imported` | Required event on successful import; taxonomy properties only |
| Loop supports community posts and search-friendly pages | Stable `/t/{category}/{slug}`, crawlable HTML, posts point at public URLs |
