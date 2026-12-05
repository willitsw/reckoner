# Import from a URL (web page → Process)

Design sketch for "paste a link to a recipe, craft project, or instruction page
and get a Process". Product decisions below are **settled** (see
[Decisions](#decisions)); implementation has not started.

Related:

- Product model: private collection only ([`README.md`](../README.md)); public
  process pages removed (PR #53 / GROWTH-007 cancelled)
- Events and privacy rules: [`analytics-taxonomy.md`](./analytics-taxonomy.md),
  [`analytics-privacy.md`](./analytics-privacy.md)
- Domain shape: [`src/domain/types.ts`](../src/domain/types.ts) (`Process`, `Step`, `MediaAsset`)
- Architecture rules: [`AGENTS.md`](../AGENTS.md) (ports over vendors, offline is a product requirement)
- Monetization / meters: [`monetization.md`](./monetization.md)

## Verdict

**Realistic, but it is three features, not one.** The work splits cleanly and
each part has a different risk profile:

| Part | Difficulty | Why |
| --- | --- | --- |
| Parsing a *well-marked-up* recipe page into steps | Low | `schema.org/Recipe` JSON-LD is already a near-complete process definition. Ads and popups do not interfere: the markup lives in the HTML, not the rendered layout. |
| Parsing an arbitrary craft / instruction page | Medium–high | No reliable markup. Needs content extraction plus (realistically) an LLM, with review-before-save UX and a cost model. |
| Pulling relevant images | Medium | Candidate selection is tractable; the hard parts are **rights** and **where the bytes live** (offline is a product requirement, so hotlinking is not really an option). |

The thing that makes this materially different from everything else in the repo
is that **it requires server-side compute we do not have today**. Settled: start
on a **Supabase Edge Function**, swappable later via the port.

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
| **Server-side fetch + extract, client calls it through a port** | **Yes (settled)** | One place to fix site quirks, cache results, hold an LLM key, enforce quotas, and keep the user's IP off the publisher's logs. Matches "ports over vendors": feature code calls a port, the fetcher is an adapter at the edge. |
| Fetch from the web app in the browser | No | CORS blocks reading cross-origin HTML. A proxy is a server, so this collapses into option 1. |
| Fetch from the native app | Partly | Technically possible (no CORS), but ships extraction logic + any LLM key in the binary, can't cache across users, needs an app release to fix one site, and exposes the user's IP/UA to publishers. Fine only as a Tier 0/1 experiment. |

**This repo has no server compute today** — Supabase (Postgres, Auth, Storage),
PowerSync, and a dev-only Node script (`scripts/early-access-api.ts`). Adding
URL import means adding a deployable service.

**Settled (D1):** start with a **Supabase Edge Function** (closest to the
existing stack, shares auth/JWT, no new vendor). Deno runtime means HTML
parsing/sanitizing libraries must be Deno-compatible. A small Node service
(the `early-access-api.ts` pattern) remains the fallback if Edge limits force
it — Readability, cheerio, or Playwright later. The app depends on a **port**,
so the runtime choice is swappable and does not leak into feature code.

## Extraction ladder

Try tiers in order, stop at the first that yields a usable draft, and record
which tier produced the result (it drives both UX copy and metrics).

| Tier | Method | Covers | Cost / risk |
| --- | --- | --- | --- |
| 0 | **User pastes the text** (no URL at all) | Everything, including app-only and paywalled sources | None. Should exist regardless — it is the honest fallback when a fetch fails. |
| 1 | `schema.org` structured data: `Recipe`, `HowTo` (JSON-LD, plus microdata/RDFa) | Most mainstream recipe sites; some instruction pages | Cheap, deterministic, testable. Quirk-heavy (see below). |
| 2 | Content extraction + DOM heuristics (Readability-style: strip nav/ads/related, then look for `<ol>`, numbered headings, "Step N" patterns) | Craft blogs, tutorials, many how-to posts | Brittle; needs a confidence signal so the UI can say "check these". |
| 3 | LLM segmentation over cleaned text → steps/headings/notes | The long tail, badly structured prose, translations | **In scope (D2).** Real per-import cost is immaterial at beta (see [Cost model](#cost-model)); non-deterministic, prompt-injection surface, needs review UX and quotas. |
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
| `HowToSection` / section headings | `Step` rows, `kind=heading` | **Settled (D4):** headings for now; nested children later only if users ask. |
| `recipeIngredient` / `HowToSupply` / `HowToTool` | Checkable `action` steps under a heading | **Settled (D5):** see below. |
| `prepTime` / `cookTime` / `totalTime` | `Process.notes` or a heading step | No timer or duration field exists. Do not invent one here. |
| `recipeYield` | `Process.notes` | Same. |
| "Notes"/"Tips" blocks | `Step` rows, `kind=note` | Markup often mislabels these as steps; reclassify. |
| Per-step source anchor | `Step.url` | `Step.url` already exists and `normalizeUrl` already enforces http(s). |
| `Recipe.image`, `HowToStep.image`, `og:image` | `MediaAsset` | Device fetches; see images section. |
| Source page URL, site name, author | `Process.sourceUrl` / `sourceSiteName` (new) | **Settled (D3):** explicit columns, not prose in notes. |

**Ingredients and supplies** have no natural home in the current model. A
recipe is "gather these 11 things, then do these 8 things", and the second half
is the only half the model represented well.

**Settled (D5):** a `heading` step ("Ingredients" / "Supplies" / "Tools")
followed by one `action` step per item — checkable as a shopping/mise-en-place
pass, no schema change. Nest the list as a child process when it is long. Do
not dump into notes, and do not invent a first-class supplies concept here.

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

### Where the bytes live — settled

| Option | Offline-safe | Rights posture | Verdict |
| --- | --- | --- | --- |
| Hotlink the publisher's URL | No | No copy made | Rejected: conflicts with offline, leaks IP, breaks on URL rotation. |
| Server fetches and writes to our bucket | Yes | We made the copy | Rejected for now (weaker posture; more new machinery). |
| **Device fetches candidate URLs and uploads through the normal capture path** | Yes | User-initiated copy | **Settled (D6).** Matches `storagePath` expecting a local file; uses `MediaRepository.attachImage` + `MediaUploadQueue`. |

Flow: the extraction service returns image **candidate URLs** (not bytes). After
the user opts in on the review screen, the device downloads each chosen image
and enters the existing capture/upload path. The server never writes imported
image bytes to Storage.

### Rights rules (settled — D6)

- Processes and imported media stay **private** to the importer (named-person
  sharing later; never world-readable). Public process pages are already
  removed (PR #53).
- Keep provenance (source page URL) on the process (`sourceUrl` / `sourceSiteName`)
  and on the media asset or its caption.
- Cap count and bytes per import; verify content-type by sniffing, not by
  extension; set a size ceiling.
- Residual risk is **site terms of service** (privacy does not cure ToS). Worth
  a short counsel conversation before launch; not a blocker on the posture
  itself. (Not legal advice.)

## Private-only posture (settled — D6 / D12)

Processes are **always private** (or later shared with named people), never
world-readable. Media lives only in the existing private bucket. The public
`/t/{category}/{slug}` template loop is **dead** — removed in PR #53;
GROWTH-007 cancelled. Direct sharing / collaboration is planned separately
(design TBD in README).

This narrows exposure: no public display/distribution, no traffic-diversion
harm for publishers, no realistic discovery path for imported photos. The
framing "the user made this copy, we stored it at their direction" holds only
if the architecture keeps the device as the image writer and never shares
derived copies across users.

What privacy does **not** cure:

| Still open | Why privacy does not cure it |
| --- | --- |
| The copy itself | Storing a full-resolution photo is reproduction whether or not anyone else can see it. US law has no general private-use exception; fair use is a defense decided after a claim, not a rule. |
| Site terms of service | Most recipe sites' terms prohibit automated access and copying regardless of what we do with the result, and that claim runs against **us**, not the user. In *hiQ v. LinkedIn* the scraper won the CFAA question for public data in the Ninth Circuit and then lost on contract: anti-scraping clauses in a user agreement were held enforceable, ending in a $500k consent judgment and permanent injunction ([Morgan Lewis](https://www.morganlewis.com/blogs/sourcingatmorganlewis/2022/12/linkedin-v-hiq-landmark-data-scraping-suit-provides-guidance-to-data-scrapers-and-web-operators)). That was a commercial scraper at scale, but the theory does not depend on volume. |
| robots.txt / bot-protection posture | Unchanged. Still no bypass. |
| Instruction text | A bare ingredient list is facts, but descriptive step text and headnotes can carry protectable expression. Private copying makes this unlikely to surface, not lawful by definition. |

### Invariants that preserve the posture

Easy to break by accident later:

- **No cross-user dedupe or shared cache of imported content (D11).** Hashing
  bytes to store one copy for many users converts N user copies into one
  service copy served to many. Caching is **per-user**, or short-lived retry
  only.
- **"Private" must mean authenticated, not unguessable.** Unlisted links get
  posted, indexed, and scraped. Named sharing (when built) uses authenticated
  grants and short-TTL signed URLs, not permanent object URLs.
- **No public read path for imported media, ever.** Already structurally true:
  the `media` bucket is created with `public = false`, objects live under
  `{owner_id}/{id}`, and RLS matches the first path segment to `auth.uid()`
  (`supabase/migrations/20260912122618_init_data_model.sql`). The
  collaborator-policy comment there anticipates named sharing without moving
  files.

### Still needed when named sharing ships

- DMCA §512(c) safe harbor: designate an agent with the Copyright Office,
  publish the contact in-product, and **renew every three years or the
  designation expires**
  ([37 CFR 201.38](https://www.ecfr.gov/current/title-37/chapter-II/subchapter-A/part-201/section-201.38)).
- A takedown path plus per-asset provenance, so a publisher's request can be
  honored quickly.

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
contact URL, rate-limit per host, cache **per user** by normalized URL (D11),
and never forward user cookies or auth.

**Expectation setting matters more than the parser.** Recipe sites should work
often; craft blogs sometimes; Pinterest and app-only sources never. The UI
should say so plainly (**D9:** explicit "this site blocks us" / "we couldn't
read that page") and offer paste, rather than failing opaquely.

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
- Per-user rate limits and quotas (**D8:** free with a generous per-day cap plus
  a global monthly budget circuit breaker that degrades to Tiers 1–2 + paste).
  Cache by normalized URL **per user** only (D11) — short-lived retry caching
  is fine; no cross-user shared derived copy.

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
  dwarfs token spend at beta volume; per-invocation Edge Functions do not —
  another reason D1 starts on Edge.
- **Tier 4 headless rendering** — seconds of CPU and hundreds of MB of RAM per
  page, plausibly 10–100x the token cost per page, and it drives instance
  sizing. Another reason to defer it.
- **Image bytes.** Storage is forever and egress recurs; a 10-image import is
  ~2MB per process. Over a year of active users this likely passes the LLM line.
- **Support time** when an extraction is confidently wrong.

### Controls, in order of leverage

1. Clean before sending (≈100x).
2. Keep the tier ladder strict — never call the LLM when Tier 1 succeeded.
3. **Cheap model class by default (D13)**; escalate only on low confidence, and
   measure whether escalation actually raises the save rate before keeping it.
4. Hard caps on input truncation and `max_tokens` (per-call ceiling).
5. Per-user daily quota **and** a global monthly budget with a circuit breaker
   that degrades to Tiers 1–2 plus paste instead of failing (D8).
6. Prompt caching for the system prompt/schema (cached input ~10x cheaper).
7. Batch APIs are 50% off but asynchronous, so they do not fit an interactive
   import.

### The caching tradeoff, quantified

A **global** cache of extraction results would be the obvious cost lever, since
popular recipes get imported repeatedly — but **D11 forbids it**: one shared
derived copy served to many users undercuts the "user made the copy" posture.
The saving it would buy is 20–40% of a bill measured in single-digit dollars
per month. **At this scale the legally cleaner choice is also affordable**;
revisit only if Tier 3 volume ever becomes a real line item.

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
   ├─ Nothing usable ──► Explicit failure copy (D9) + paste-the-text fallback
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
**no content-derived properties, including hashes** (rule 4).

**Settled (D7):** import events carry tier, outcome, and counts — **not** the
URL and **not** a source domain. Revisit with an explicit allowlist only if a
metric later proves it necessary.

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
| P3 | Tier 2 heuristics, then Tier 3 LLM (cheap model class) behind quotas. |
| P4 | Tier 4 headless rendering, only if demand justifies the infra. |

P0 is worth doing on its own: it is useful, it is testable without any new
infrastructure, and it de-risks every later phase. Product decisions below no
longer block starting P0.

## Decisions

Settled 2026-12-05. Implementation beads may treat these as given.

| # | Decision | Answer |
| --- | --- | --- |
| D1 | Where extraction runs | **Supabase Edge Function first**; may move to a Node service later. Port keeps the choice swappable. |
| D2 | LLM dependency | **Yes** — Tier 3 in scope, behind Tiers 1–2 and quotas. Cost is not the blocker; vendor/quality risk is. |
| D3 | Provenance storage | **New columns** `Process.sourceUrl` / `sourceSiteName` (schema + PowerSync). |
| D4 | Sections | **Heading steps** for now; nested children only if users ask later. |
| D5 | Ingredients / supplies | **Option 1:** heading + checkable action steps; nest when the list is long. No new domain concept. |
| D6 | Legal / media posture | **Private only**; **device fetches** image candidates and uploads via the normal capture path. Attributed. Residual ToS risk — counsel before launch. |
| D7 | Analytics source domain | **No domain / no URL** in events. Revisit with an allowlist only if needed. |
| D8 | Quota / entitlement | **Free** with a generous per-day cap + global budget breaker (abuse bound, not monetization). First meter on `EntitlementPort`. |
| D9 | Failure UX | **Explicit and honest** ("this site blocks us" / "we couldn't read that") + paste fallback. |
| D10 | First corpus | Launch wedges (photography, cycling, 3d_printing) **plus ~10 mainstream recipe sites** — pick concrete hosts when filing P1 fixtures. |
| D11 | Cache scope | **Per-user** only; short-lived retry caching OK. No cross-user shared derived copy. |
| D12 | Public `/t/...` loop | **Dead.** Already removed (PR #53); GROWTH-007 cancelled. Named sharing/collaboration TBD separately. |
| D13 | Model class | **Cheap class by default**; escalate on low confidence only if save-rate data justifies the 10–80× step. |

## Non-goals (v1)

- Bypassing bot protection, paywalls, or consent walls
- Video/transcript import (YouTube, TikTok)
- Importing a whole site or a listicle as many processes at once
- Re-fetching to keep an imported process in sync with its source
- Any public process page or public discovery of imported (or authored) content
- Unlisted/secret-link sharing as a substitute for authenticated access
- A new domain concept for ingredients, quantities, or timers
- Server-side write of imported image bytes into Storage

## Proposed beads

Product decisions above are settled. File implementation beads when ready to
build; TDD per [`AGENTS.md`](../AGENTS.md).

| Proposed | Work |
| --- | --- |
| P0.0 | Schema: `processes.source_url` / `source_site_name` (+ PowerSync / RLS) |
| P0.1 | `ExtractedProcessDraft` domain type + pure validation (TDD) |
| P0.2 | Paste-text → draft mapper + fixture corpus (ingredients as heading+actions; sections as headings) |
| P0.3 | Draft review UI + save via `ProcessRepository` (+ `testID`s, Playwright); explicit failure + paste |
| P1.1 | `WebImportPort` + memory/fixture adapter |
| P1.2 | Edge Function skeleton: fetch, SSRF guards, robots, **per-user** caching |
| P1.3 | Tier 1 structured-data extractor against the fixture corpus (D10 hosts) |
| P1.4 | HTTP adapter + DI wiring + offline/error states |
| P2.1 | Image candidate selection + opt-in picker |
| P2.2 | Device fetch of candidates → local file → `MediaRepository` / upload queue |
| P3.1 | Tier 2 heuristic extractor |
| P3.2 | Tier 3 LLM extractor (cheap model) behind quota |
| P3.3 | Cost telemetry + per-user quota + global budget circuit breaker |
| X.1 | Taxonomy update: `url_import_*` events + `process_created.source=url_import` (no domain) |
