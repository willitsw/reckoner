# Import from a URL (web page → Process)

Design sketch for "paste a link to a recipe, craft project, or instruction page
and get a Process". **Feasibility and decisions only — no implementation.**

Related:

- Product model: private collection only (no public snapshot import path; public templates were removed).
- Events and privacy rules: [`analytics-taxonomy.md`](./analytics-taxonomy.md),
  [`analytics-privacy.md`](./analytics-privacy.md)
- Domain shape: [`src/domain/types.ts`](../src/domain/types.ts) (`Process`, `Step`, `MediaAsset`)
- Architecture rules: [`AGENTS.md`](../AGENTS.md) (ports over vendors, offline is a product requirement)

## Verdict

**Realistic, but it is three features, not one.** The work splits cleanly and
each part has a different risk profile:

| Part | Difficulty | Why |
| --- | --- | --- |
| Parsing a *well-marked-up* recipe page into steps | Low | `schema.org/Recipe` JSON-LD is already a near-complete process definition. Ads and popups do not interfere: the markup lives in the HTML, not the rendered layout. |
| Parsing an arbitrary craft / instruction page | Medium–high | No reliable markup. Needs content extraction plus (realistically) an LLM, with review-before-save UX and a cost model. |
| Pulling relevant images | Medium | Candidate selection is tractable; the hard parts are **rights** and **where the bytes live** (offline is a product requirement, so hotlinking is not really an option). |

The thing that makes this materially different from everything else in the repo
is that **it requires server-side compute we do not have today**. That is the
decision to make first; the parsing ladder below is comparatively ordinary work.

Ads and popups — the stated worry — are mostly *not* the blocker. The real
failure modes are bot protection, paywalls, and JS-only rendering, which no
amount of cleverness in the parser fixes and which we should not try to defeat.

## Goal

A user pasting a link gets an **editable draft** process in their library:
ordered steps, sensible headings, optional images, and a visible link back to
the source. They review and edit before anything is saved. Partial extraction
is the normal outcome, not an error state.

Non-goal for v1: a one-tap "perfect import" with no review.

## Core decision: extraction runs on a server, not on the device

| Option | Viable? | Notes |
| --- | --- | --- |
| **Server-side fetch + extract, client calls it through a port** | **Yes (recommended)** | One place to fix site quirks, cache results, hold an LLM key, enforce quotas, and keep the user's IP off the publisher's logs. Matches "ports over vendors": feature code calls a port, the fetcher is an adapter at the edge. |
| Fetch from the web app in the browser | No | CORS blocks reading cross-origin HTML. A proxy is a server, so this collapses into option 1. |
| Fetch from the native app | Partly | Technically possible (no CORS), but ships extraction logic + any LLM key in the binary, can't cache across users, needs an app release to fix one site, and exposes the user's IP/UA to publishers. Fine only as a Tier 0/1 experiment. |

**This repo has no server compute today** — Supabase (Postgres, Auth, Storage),
PowerSync, and a dev-only Node script (`scripts/early-access-api.ts`). Adding
URL import means adding a deployable service. Candidates:

- **Supabase Edge Function** — closest to the existing stack, shares auth/JWT,
  no new vendor. Deno runtime; HTML parsing and sanitizing libraries need to be
  Deno-compatible.
- **Small Node service** (the `early-access-api.ts` pattern, deployed) — widest
  library choice (Readability, cheerio, Playwright later), but a new deploy
  target, new secrets, new ops surface.

Either way the app depends on a **port**, so the choice is swappable and does
not leak into feature code.

## Extraction ladder

Try tiers in order, stop at the first that yields a usable draft, and record
which tier produced the result (it drives both UX copy and metrics).

| Tier | Method | Covers | Cost / risk |
| --- | --- | --- | --- |
| 0 | **User pastes the text** (no URL at all) | Everything, including app-only and paywalled sources | None. Should exist regardless — it is the honest fallback when a fetch fails. |
| 1 | `schema.org` structured data: `Recipe`, `HowTo` (JSON-LD, plus microdata/RDFa) | Most mainstream recipe sites; some instruction pages | Cheap, deterministic, testable. Quirk-heavy (see below). |
| 2 | Content extraction + DOM heuristics (Readability-style: strip nav/ads/related, then look for `<ol>`, numbered headings, "Step N" patterns) | Craft blogs, tutorials, many how-to posts | Brittle; needs a confidence signal so the UI can say "check these". |
| 3 | LLM segmentation over cleaned text → steps/headings/notes | The long tail, badly structured prose, translations | Real per-import cost, non-deterministic, prompt-injection surface, needs review UX and quotas. |
| 4 | Headless browser render before extraction | JS-only / SPA pages | Heavy infra (browser in the service). Defer until demand is proven. |

### What the markup actually looks like in the wild

Published samples are small and skewed toward English WordPress recipe sites,
so treat these as **indicative, not authoritative** — we should measure our own
target corpus before promising coverage:

- One sample of 459 recipe pages across 24 sites found `Recipe` JSON-LD on 399
  (~87%), with ~73% of pages sending a clean `HowToStep` list; ~15% of pages had
  at least one JSON-LD block that `JSON.parse` rejects
  ([Tiny Plates](https://www.tinyplates.dev/blog/recipe-schema-markup-in-the-wild)).
- A second, smaller sample (60 `Recipe` nodes) found `recipeInstructions`
  declared on all 60 but holding text on 56, with 46 using `HowToStep` lists, 6
  a single text blob, 5 plain strings, and 2 an empty array
  ([Lantad](https://lantad.co/blog/recipe-schema-5-of-60-nodes-declared-an-empty-field)).

Known quirks any Tier 1 parser must survive (all observed in those samples):
multiple JSON-LD blocks per page, `@graph` wrappers, invalid JSON, HTML inside
step strings, section headings sent as steps, "Notes"/"Tips"/"Storage" marked up
as cooking steps, one step split mid-sentence, duplicated steps, credits and
nutrition text glued onto the last step, and step `name` containing a copy of
the whole step text.

**For craft pages, do not count on `HowTo` markup.** Google deprecated the
HowTo rich result in September 2023
([Search Central](https://developers.google.com/search/blog/2023/08/howto-faq-changes)),
so the SEO incentive to publish it is gone. The type is still valid
schema.org and plenty of older pages carry it, but new instruction content
mostly will not. Craft pages land on Tier 2/3.

## Mapping extracted content to the domain

Current shape: `Process` (title, notes) + ordered `Step` rows
(`kind: action | heading | note`, `optional`, `body`, `notes`, `url`,
`childProcessId`) + `MediaAsset`. There is no quantity, duration, or
ingredient concept.

| Source | Target | Notes |
| --- | --- | --- |
| `Recipe.name` / `HowTo.name` / `og:title` / `<title>` | `Process.title` | Strip site-name suffixes ("… \| Serious Eats"). |
| `description` | `Process.notes` (first line) | Keep short; the source link goes here too. |
| `recipeInstructions` / `HowTo.step` | `Step` rows, `kind=action` | Split blobs on sentence/number boundaries; preserve order via fractional `position`. |
| `HowToSection` / section headings | `Step` rows, `kind=heading` | Or nested child processes — see open decision D4. |
| `recipeIngredient` / `HowToSupply` / `HowToTool` | **No natural home** | See below. |
| `prepTime` / `cookTime` / `totalTime` | `Process.notes` or a heading step | No timer or duration field exists. Do not invent one here. |
| `recipeYield` | `Process.notes` | Same. |
| "Notes"/"Tips" blocks | `Step` rows, `kind=note` | Markup often mislabels these as steps; reclassify. |
| Per-step source anchor | `Step.url` | `Step.url` already exists and `normalizeUrl` already enforces http(s). |
| `Recipe.image`, `HowToStep.image`, `og:image` | `MediaAsset` | See images section. |
| Source page URL, site name, author | Provenance | **No field for this today** — see open decision D3. |

**Ingredients and supplies are the biggest impedance mismatch.** A recipe is
"gather these 11 things, then do these 8 things", and the second half is the
only half the model represents well. Options, in increasing order of cost:

1. A `heading` step "Ingredients" followed by `action` steps (one per
   ingredient) — checkable as a shopping/mise-en-place pass, no schema change.
   Verbose but works today, and nests well: ingredients as a child process is
   exactly the "reusable nested routine" pitch.
2. Dump them into `Process.notes` as text — cheap, not checkable, loses the
   best part of the feature.
3. Add a first-class supplies concept to the domain — out of scope for an
   import feature; would need its own product decision.

Recommendation: **option 1**, with the ingredient list as a nested child
process when it is long. It uses the existing nesting story rather than
stretching the schema.

## Images (the extra credit)

### Picking candidates

In priority order: `HowToStep.image` (already step-aligned — the ideal case),
`Recipe.image` / `og:image` (cover), then inline `<img>` elements inside the
extracted content region, paired to the nearest step by document position.

Filters that remove most junk: drop images outside the extracted content
region; drop below a minimum pixel/byte size; prefer the largest `srcset`
candidate; reject known non-content patterns (tracking pixels, avatars, logos,
badges, ad-network and CDN ad paths); dedupe by URL and by size; cap the total
count per import.

### Where the bytes live — a real decision

| Option | Offline-safe | Rights posture | Verdict |
| --- | --- | --- | --- |
| **Hotlink** the publisher's URL | No | No copy made | Conflicts with "offline is a product requirement", leaks the user's IP to the publisher on every render, and breaks silently when URLs rotate. |
| **Copy into our Storage** via `MediaRepository` | Yes | We are storing someone else's copyrighted image | Works with the existing media/upload-queue path, but needs the rights rules below. |

If we copy, the existing media path mostly fits: `MediaRepository.attachImage`
+ `MediaUploadQueue`. The gap is that `storagePath` today expects a *local*
path/data URI produced by on-device capture. A server-fetched image needs
either (a) the device to download it and enter the normal capture path, or
(b) a server-side write into the media bucket plus a synced `media_assets` row,
which is a new path through RLS and the upload queue. **(a) is less new
machinery** and keeps the device as the only writer.

### Rights rules (proposed, pending the legal decision in D6)

- Imported images stay **private to the importer's library**. They must never
  flow into a published public template — v1 sharing already excludes media, so
  this is consistent rather than a new rule.
- Keep provenance (source page URL) on the asset or its caption.
- Cap count and bytes per import; verify content-type by sniffing, not by
  extension; set a size ceiling.

## If sharing is never public

A variant worth costing explicitly: processes are **always private or shared
with named people**, never world-readable, and media lives only in the existing
private bucket. (Not legal advice — this records the engineering consequences
and what still needs counsel input.)

This genuinely narrows the exposure. It takes public display and distribution
off the table, removes the traffic-diversion harm that publishers actually
object to in recipe aggregators, and removes the realistic discovery path
(nobody finds their photo on a site that has no pages). It also makes "the user
made this copy, we stored it at their direction" an available framing — but
only if the architecture backs that up.

What it does **not** change:

| Still open | Why privacy does not cure it |
| --- | --- |
| The copy itself | Storing a full-resolution photo is reproduction whether or not anyone else can see it. US law has no general private-use exception; fair use is a defense decided after a claim, not a rule. |
| Site terms of service | Most recipe sites' terms prohibit automated access and copying regardless of what we do with the result, and that claim runs against **us**, not the user. In *hiQ v. LinkedIn* the scraper won the CFAA question for public data in the Ninth Circuit and then lost on contract: anti-scraping clauses in a user agreement were held enforceable, ending in a $500k consent judgment and permanent injunction ([Morgan Lewis](https://www.morganlewis.com/blogs/sourcingatmorganlewis/2022/12/linkedin-v-hiq-landmark-data-scraping-suit-provides-guidance-to-data-scrapers-and-web-operators)). That was a commercial scraper at scale, but the theory does not depend on volume. |
| robots.txt / bot-protection posture | Unchanged. Still no bypass. |
| Instruction text | A bare ingredient list is facts, but descriptive step text and headnotes can carry protectable expression. Private copying makes this unlikely to surface, not lawful by definition. |

### Who makes the copy is the lever

| Variant | Posture |
| --- | --- |
| Server fetches the image and writes it to our bucket | Weakest: we made the copy. |
| **Server returns image URLs; the device fetches and uploads through the normal capture path** | **Best available**: the copy is user-initiated and user-stored. Also the simpler engineering path, since `storagePath` already expects a local file. |
| Store no bytes; keep the source URL and let users attach their own photos | Clearest, weakest product. |

### Invariants that preserve the posture

These are easy to break by accident later:

- **No cross-user dedupe or shared cache of imported content.** Hashing bytes
  to store one copy for many users converts N user copies into one service copy
  served to many — exactly the fact pattern the framing above depends on
  avoiding. Caching must be per-user or short-lived retry only (this corrects
  the "cache by normalized URL" line under [Safety](#safety-and-abuse-server-side)).
- **"Private" must mean authenticated, not unguessable.** Unlisted links get
  posted, indexed, and scraped, so they are functionally public. Sharing with
  named people has to be an authenticated grant with short-TTL signed URLs, not
  permanent object URLs.
- **No public read path for imported media, ever.** Already structurally true:
  the `media` bucket is created with `public = false`, objects live under
  `{owner_id}/{id}`, and RLS matches the first path segment to `auth.uid()`
  (`supabase/migrations/20260912122618_init_data_model.sql`). The
  collaborator-policy comment there anticipates named sharing without moving
  files, so this costs nothing new.

### Still needed even in a fully private product

- If users can share with other users, we host material at their direction, so
  DMCA §512(c) safe harbor becomes worth having: designate an agent with the
  Copyright Office, publish the contact in-product, and **renew every three
  years or the designation expires**
  ([37 CFR 201.38](https://www.ecfr.gov/current/title-37/chapter-II/subchapter-A/part-201/section-201.38)).
- A takedown path plus per-asset provenance, so a publisher's request can be
  honored quickly instead of argued about.

### The cost is growth, not engineering

Going fully private removes the acquisition loop the repo is currently built
around: `/t/{category}/{slug}`, the community posts, search-friendly pages, and
the `template_viewed` / `template_imported` funnel. A middle path keeps public
pages for **Reckoner-authored or user-authored-from-scratch** processes while
barring URL-imported ones from publishing — one flag set at import, checked at
publish. That keeps both the loop and the clean import posture, at the cost of
an invariant to enforce (D12).

## Pages that fight back

| Obstacle | Effect on Tier 1 | Effect on Tier 2/3 | Policy |
| --- | --- | --- | --- |
| Ad slots, interstitials, newsletter popups, cookie banners | **None** — markup is in the HTML | Handled by content extraction | Not the real problem. |
| Bot protection (Cloudflare/Akamai challenges, UA blocking) | Fatal (403) | Fatal | **Do not bypass.** Identify our fetcher honestly, respect 403/429, fall back to paste. |
| Paywall / content not in the HTML | Fatal | Fatal | Fall back to paste; never attempt to defeat a paywall. |
| JS-only rendering | Usually fatal | Fatal | Tier 4 only, and only if demand justifies it. |
| Consent-gated EU pages | Usually fine | Often fatal | Fall back to paste. |
| Listicle pages ("30 fall crafts") | Ambiguous — many `HowTo` nodes or none | Produces mush | Detect multiple candidates and ask the user which one, or decline. |
| Video-first pages (YouTube, TikTok) | Description text only | Weak | Out of scope for v1; transcript import is a separate feature. |

Also: honor `robots.txt` for our fetcher, send a descriptive User-Agent with a
contact URL, rate-limit per host, cache per normalized URL, and never forward
user cookies or auth.

**Expectation setting matters more than the parser.** Recipe sites should work
often; craft blogs sometimes; Pinterest and app-only sources never. The UI
should say so plainly and offer paste, rather than failing opaquely.

## Safety and abuse (server-side)

Fetching a user-supplied URL from our infrastructure is an SSRF surface:

- Block private/loopback/link-local ranges and cloud metadata endpoints — **after
  DNS resolution**, and re-check on every redirect hop.
- Cap redirects, response size, and total time; stream and abort over the cap.
- Allowlist content types (`text/html`, `application/xhtml+xml`; images only for
  the media fetch).
- Sanitize extracted HTML before it ever reaches a render path.
- Treat page text reaching Tier 3 as **untrusted input to the LLM** (a page can
  contain "ignore previous instructions"). Constrain output to a schema, never
  let extraction output trigger tool calls or writes directly.
- Per-user rate limits and quotas. Cache by normalized URL to collapse
  repeats — but **per user**, not globally, if the private-only posture below
  is adopted (D11).

## Cost model

Tier 3 introduces the **first true per-action variable cost in the product**.
Everything today is step-function subscription spend (Supabase tier, PowerSync
tier) where the marginal cost of one more user action is zero. That shift
matters more than the absolute numbers, which are small.

### Per-import token math

A boilerplate-stripped article is roughly 1,000–3,000 words (~1,300–4,000
tokens). A structured draft of 10–30 steps is ~600–1,500 output tokens. Raw
HTML for the same page is ~75k–250k tokens. List prices below are USD per 1M
tokens, read December 2026 — confirm before budgeting, and note Gemini Flash is
on an introductory rate that roughly doubles on 1 January 2027
([tracker](https://aibriefing.io/trackers/api-pricing/)).

| Model class (in / out per 1M) | Cleaned text (3k in, 1k out) | Raw HTML (150k in, 1k out) |
| --- | --- | --- |
| Claude Haiku 5.5, GPT-6 Luna ($0.10 / $0.50) | **$0.0008** | ~$0.078 (long-prompt tier) |
| GPT-5.4 mini ($0.75 / $4.50) | $0.0068 | $0.117 |
| Gemini 3.8 Flash ($0.75 / $3.75 promo) | $0.006 (→$0.012 in Jan) | $0.117 (→$0.23) |
| Frontier, e.g. GPT-6.2 Astra ($8 / $40) | $0.064 | $1.24 |

Two things fall out immediately:

1. **Cleaning before the call is worth ~100x**, and it costs CPU rather than
   tokens. Never send raw HTML. This alone justifies Tier 2's extraction step
   even when Tier 2 cannot produce a draft on its own.
2. **Output is priced 5–8x input on every model**, so constrain the response
   schema and cap `max_tokens`. Avoid reasoning models here — thinking bills as
   output.

### What it costs at realistic volume

Only pages that fall through Tiers 0–2 reach the LLM. If structured data covers
most mainstream recipe pages, something like 30–40% of imports reach Tier 3.

| Scenario | LLM calls / month | Haiku-class | mini-class | Frontier |
| --- | --- | --- | --- | --- |
| Beta: 200 users × 3 imports, 30% reach Tier 3 | 180 | $0.14 | $1.22 | $11.52 |
| 1,000 users × 5 imports, 40% reach Tier 3 | 2,000 | $1.60 | $13.50 | $128 |
| Unbounded abuse: one script, 100k imports | 100,000 | $80 | $675 | $6,400 |

**Normal usage is noise; the tail is the risk.** No plausible organic volume
makes the token bill material at this product's scale. The bill only becomes
frightening when something is uncapped, which makes quotas a blast-radius
control rather than a monetization device.

### Costs that will exceed the token spend

- **The service itself.** An always-on container has a fixed monthly floor that
  dwarfs token spend at beta volume; per-invocation Edge Functions do not. This
  is a real input to D1.
- **Tier 4 headless rendering** — seconds of CPU and hundreds of MB of RAM per
  page, plausibly 10–100x the token cost per page, and it drives instance
  sizing. Another reason to defer it.
- **Image bytes.** Storage is forever and egress recurs; a 10-image import is
  ~2MB per process. Over a year of active users this likely passes the LLM line.
- **Support time** when an extraction is confidently wrong.

### Controls, in order of leverage

1. Clean before sending (≈100x).
2. Keep the tier ladder strict — never call the LLM when Tier 1 succeeded.
3. Cheap model by default; escalate only on low confidence, and measure whether
   escalation actually raises the save rate before keeping it.
4. Hard caps on input truncation and `max_tokens` (per-call ceiling).
5. Per-user daily quota **and** a global monthly budget with a circuit breaker
   that degrades to Tiers 1–2 plus paste instead of failing.
6. Prompt caching for the system prompt/schema (cached input ~10x cheaper).
7. Batch APIs are 50% off but asynchronous, so they do not fit an interactive
   import.

### The caching tradeoff, quantified

A **global** cache of extraction results is the obvious cost lever, since
popular recipes get imported repeatedly — but it is exactly what D11 says to
avoid, because one shared derived copy served to many users undercuts the
"user made the copy" posture. The saving it buys is 20–40% of a bill measured
in single-digit dollars per month. **At this scale the legally cleaner choice
is also affordable**, so keep the cache per-user and revisit only if Tier 3
volume ever becomes a real line item.

### Instrumentation

Log per import: tier reached, model, input/output tokens, latency, outcome, and
whether the user saved the draft. The metric that matters is **cost per
accepted import**, not cost per call — failed and retried extractions are paid
for too, so budget roughly 1.3–1.8x the naive per-call price. This is
server-side ops telemetry, separate from `AnalyticsPort`; the taxonomy's
no-URL rule governs product analytics, and ops logs should still not retain
page content beyond debugging need.

Latency is also a cost: Tier 3 adds seconds to a flow where the user is
watching. Show the draft as it resolves rather than a long spinner.

## UX: review before save

```text
Paste URL
   │
   ▼
Extracting… (cancellable; honest about which tier is running)
   │
   ├─ Nothing usable ──► "We couldn't read that page" + paste-the-text fallback
   │
   └─ Draft ──► Review screen
                 ├─ per-step edit / delete / merge / split / mark optional
                 ├─ reclassify action ↔ heading ↔ note
                 ├─ image picker (opt-in per image, cover selection)
                 ├─ source attribution shown, not hidden
                 └─ Save to library ──► ProcessRepository (normal editable rows)
```

Nothing is written to the library until the user saves. Low-confidence results
should be visibly flagged, not silently smoothed over.

**Offline**: import needs the network. Recommend blocking with a clear message
in v1 rather than queueing the URL — the review step needs the user present
anyway, so a queue adds an async surface without buying much.

## Analytics

The taxonomy's hard privacy rules bite here: **no user-typed URLs** (rule 2) and
**no content-derived properties, including hashes** (rule 4). So import events
can carry tier, outcome, and counts — but not the URL, and not the domain unless
we add a short allowlist enum with `other`. That is open decision D7.

Proposed events (all gate `account`, all properties opaque or enum):

| Event | Properties |
| --- | --- |
| `url_import_started` | `surface=app` |
| `url_import_extracted` | `extractor_tier` (`structured_data` \| `heuristic` \| `llm` \| `paste`), `outcome` (`ok` \| `partial` \| `failed`), `step_count`, `image_candidate_count`, `had_structured_data` |
| `url_import_saved` | `process_id`, `step_count`, `image_count`, `extractor_tier` |

Saving should also emit `process_created`, which means adding `url_import` to
that event's `source` enum — a taxonomy change plus an `event_version` bump.

## Architecture sketch (for implementers)

Ports over vendors; composition at the boundary. Suggested port under
`src/ports/` (name flexible), e.g. `WebImportPort`:

- `extractFromUrl(url: string): Promise<ExtractedProcessDraft>`
- `extractFromText(text: string): Promise<ExtractedProcessDraft>` (Tier 0)

With a pure domain type:

```ts
type ExtractedProcessDraft = {
  title: string;
  notes: string;
  sourceUrl: string | null;
  sourceSiteName: string | null;
  extractorTier: 'structured_data' | 'heuristic' | 'llm' | 'paste';
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];              // user-facing, no stack traces
  steps: ExtractedStep[];          // kind/body/notes/url/optional, flat with depth
  imageCandidates: ExtractedImage[]; // url, width/height, stepIndex | null, isCoverHint
};
```

Pieces:

| Piece | Role |
| --- | --- |
| `src/domain/extracted-draft.ts` | Pure types + normalization/validation |
| `src/modules/web-import/draft-from-structured-data.ts` | Pure JSON-LD/microdata → draft (the quirk-handling core; unit-testable) |
| `src/modules/web-import/save-draft.ts` | Draft → library via `ProcessRepository` (mirrors `import-public-template.ts`), media via `MediaRepository` + queue |
| `src/adapters/memory/web-import.ts` | Fixture adapter for tests/E2E (no network) |
| `src/adapters/http/web-import.ts` | Calls the extraction service |
| Extraction service | Fetch, sanitize, tier ladder, LLM call, caching, quotas |

No LLM SDK in feature code — it lives behind the service boundary, exactly as
analytics and storage vendors do.

### Test coverage (when implementing)

- **Fixture corpus**: committed trimmed HTML files per quirk (clean `HowToStep`
  list, `HowToSection`, single blob, numbered string, notes-as-steps, duplicate
  step, invalid JSON block, `@graph` wrapper, no markup at all). Pure mapper
  tests assert the resulting draft. No live network in CI, ever.
- **Port contract tests** shared by memory and HTTP adapters.
- **Save path**: draft → editable owned processes; nested ingredient child when
  the rule applies; media opt-in respected; nothing written on cancel.
- **Safety**: SSRF guards (private IPs, redirect to private IP, oversized body,
  wrong content type) tested at the service layer.
- **Tier 3** is asserted on *shape* (schema-valid, step count in range, no HTML
  leakage) against recorded responses — not on exact text.
- **E2E**: Playwright against a local fixture server; paste fallback path.

## Phasing

| Phase | Scope |
| --- | --- |
| P0 | Paste-the-text import + draft review UI + save path. No server, no network. Proves the model mapping and the review UX. |
| P1 | Extraction service + `WebImportPort` + Tier 1 structured data, text only. |
| P2 | Images (candidate picking, opt-in, copy into Storage via the device path). |
| P3 | Tier 2 heuristics, then Tier 3 LLM behind quotas/entitlement. |
| P4 | Tier 4 headless rendering, only if demand justifies the infra. |

P0 is worth doing on its own: it is useful, it is testable without any new
infrastructure, and it de-risks every later phase.

## Open decisions

| # | Decision | Why it blocks | Recommendation |
| --- | --- | --- | --- |
| D1 | Where extraction runs: Supabase Edge Function vs a small Node service | Determines libraries, deploy, secrets, ops | Edge Function if Deno-compatible parsing suffices; Node service if we want Readability/Playwright later |
| D2 | Do we accept an LLM dependency (and its per-import cost) at all? | Decides whether the craft/long-tail half of the feature exists | Yes, behind Tier 1/2 and gated by quota. Cheap-model-class spend is immaterial at beta volume (see [Cost model](#cost-model)); the dependency to weigh is vendor risk and quality, not price |
| D3 | Provenance storage: new `Process.sourceUrl` / `sourceSiteName` columns vs notes text | Schema migration + RLS + PowerSync schema vs lossy text | Add explicit columns — attribution should be structured, not prose |
| D4 | Sections → heading steps vs nested child processes | Changes draft shape and the nesting story | Heading steps in P0/P1; nested children once there is a signal users want them |
| D5 | Ingredients/supplies representation (option 1/2/3 above) | Determines whether recipes feel first-class | Option 1 (checkable steps, nested when long) |
| D6 | Legal posture on importing third-party text and images | Gates images entirely, and gates any interaction with publishing | Private-only, attributed, never auto-publishable, **and let the device fetch the bytes** (see [If sharing is never public](#if-sharing-is-never-public)). Residual risk is site terms of service, which privacy does not cure — worth a short counsel conversation before launch |
| D7 | Analytics: may import events carry an allowlisted source domain? | Taxonomy forbids user-typed URLs today | Ship without domain; revisit with an explicit allowlist if the metric proves necessary |
| D8 | Quota / entitlement: is URL import free, metered, or paid? | Cost control for Tier 3 — and the first feature that forces a meter, since `EntitlementPort` deliberately has none | Free with a generous per-day cap plus a global budget breaker. The cap exists to bound abuse, not to monetize: organic usage costs cents |
| D13 | Which model class, and does escalation-on-low-confidence earn its 10–80x price step? | Largest single swing in per-import cost | Start cheap-class, measure save rate, escalate only if the data justifies it |
| D9 | Failure UX: silent paste fallback vs an explicit "this site blocks us" message | Trust and support load | Explicit and honest |
| D10 | Scope of the first corpus (which 20–30 sites must work) | Makes "does it work?" measurable instead of vibes | Pick from the launch wedges: photography, cycling, 3d_printing, plus 10 mainstream recipe sites |
| D11 | Is the extraction/media cache per-user or shared across users? | A shared cache undercuts the "user made the copy" posture; a per-user cache costs more fetches | Per-user, with short-lived retry caching only |
| D12 | Does the public `/t/{category}/{slug}` loop survive, and are imported processes barred from publishing? | Couples the legal posture to the entire growth plan | Keep the loop for authored content; set a flag at import and block publish for imported processes |

## Non-goals (v1)

- Bypassing bot protection, paywalls, or consent walls
- Video/transcript import (YouTube, TikTok)
- Importing a whole site or a listicle as many processes at once
- Re-fetching to keep an imported process in sync with its source
- Publishing imported third-party content through the `/t/{category}/{slug}` loop
- Unlisted/secret-link sharing as a substitute for authenticated access
- A new domain concept for ingredients, quantities, or timers

## Proposed beads

Not yet filed — D1, D2, and D6 should be settled first, since they decide
whether phases P1–P3 exist at all.

| Proposed | Work |
| --- | --- |
| Design decision bead | Resolve D1/D2/D6 and record the answers here |
| P0.1 | `ExtractedProcessDraft` domain type + pure validation (TDD) |
| P0.2 | Paste-text → draft mapper + fixture corpus |
| P0.3 | Draft review UI + save via `ProcessRepository` (+ `testID`s, Playwright) |
| P1.1 | `WebImportPort` + memory/fixture adapter |
| P1.2 | Extraction service skeleton: fetch, SSRF guards, robots, caching |
| P1.3 | Tier 1 structured-data extractor against the fixture corpus |
| P1.4 | HTTP adapter + DI wiring + offline/error states |
| P2.1 | Image candidate selection + opt-in picker |
| P2.2 | Image copy into Storage through the device capture path |
| P3.1 | Tier 2 heuristic extractor |
| P3.2 | Tier 3 LLM extractor behind quota |
| P3.3 | Cost telemetry + per-user quota + global budget circuit breaker |
| X.1 | Taxonomy update: `url_import_*` events + `process_created.source=url_import` |
