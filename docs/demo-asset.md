# GROWTH-003 demo asset

Reusable, fictional demo of Reckoner’s nesting differentiator for the landing
page and community launch posts. **No real user data.**

## What this is

A scripted walkthrough:

1. Create **Camera body check** (reusable sub-routine).
2. Create **Pack camera bag**.
3. **Include** Camera body check inside Pack camera bag.
4. **Run** the pack-out; nested steps expand inline.
5. Check steps through completion.

Marketing one-liner:

> Pack camera bag includes Camera body check — nest the routines you reuse.

## Durable files

| Path | Role |
| --- | --- |
| [`src/dev/demo-asset/pack-camera-bag.seed.json`](../src/dev/demo-asset/pack-camera-bag.seed.json) | Seed processes, storyboard beats, run script, marketing copy (importable JSON) |
| [`src/dev/seed-demo-asset.ts`](../src/dev/seed-demo-asset.ts) | Import seed → create via `ProcessRepository`; optional run replay |
| [`tests/demo-asset.test.ts`](../tests/demo-asset.test.ts) | Asserts nesting + completed run with fake data |
| This doc | Storyboard, capture notes, reuse for landing / posts |

Nothing in the app or npm scripts calls `seedDemoAsset`; it is exercised by the test and available for manual capture.

Related (broader hobby library, not the short ad flow):
[`src/dev/demo-library.ts`](../src/dev/demo-library.ts).

## Storyboard (screen recording)

Approximate length: **~38 seconds**. Pause on the include and nested run frames.

| Beat | Screen | On screen | Narration |
| --- | --- | --- | --- |
| 1 | Library | Create **Camera body check** | First, save the sub-routine you reuse. |
| 2 | Editor | Battery, card, optional wipe, lens | A few concrete gear steps. |
| 3 | Library | Create **Pack camera bag** | Now the weekend pack-out. |
| 4 | Editor | Include Camera body check under Body | Nest so the sub-routine stays live. |
| 5 | Run | Nested body steps expand | When you run it, the nest expands in place. |
| 6 | Run | Check pack + nested body steps | One run, reusable parts. |
| 7 | Run | Complete | Same nest next weekend — no rebuild. |

Copy for captions and landing callouts lives under `marketingCopy` in the seed JSON.

## How to seed / replay (no video required)

With the app’s memory (or any) process + run adapters:

```ts
import { createMemoryLibrary } from '@/src/adapters/memory/process-repository';
import { replayDemoAsset } from '@/src/dev/seed-demo-asset';

const { processes, runs } = createMemoryLibrary();
await replayDemoAsset(processes, runs, 'user_demo');
```

Automated check:

```bash
npx tsx --test tests/demo-asset.test.ts
```

In a running __DEV__ build you can also load the broader sample library
(**Load sample processes**) which includes the same Pack camera bag → Camera
body check nest for manual capture.

## How to record (optional video)

1. Sign in with the local demo account (`npm run seed:dev` + __DEV__ “Use demo account”), or any throwaway account with no real content.
2. Prefer a clean library; seed with `seedDemoAsset` / sample processes if needed.
3. Follow the storyboard beats above (or the `storyboard` array in the JSON).
4. Capture **phone frame or web**, portrait, ~9:16 for Shorts/Reels or 16:9 for landing.
5. Keep titles readable; do not show real emails, photos, or private notes.
6. Export a short MP4/WebM; prefer hosting outside the repo. Only commit a small
   lightweight artifact if you generate one — the JSON + this script are enough.

## Reuse for other growth beads

- **GROWTH-001 (landing):** use `marketingCopy.landingCallout` and a still or
  clip of beats 4–5 (include + nested run).
- **GROWTH-002 / GROWTH-005 (community posts):** lead with
  `marketingCopy.communityPostHook`, then the checklist bodies from the seed.
- **GROWTH-004 (template library):** this seed is the photography nesting
  example; keep titles aligned with [`marketing-plan.md`](./marketing-plan.md).

## Privacy

- Persona email `demo@reckoner.example` is fictional.
- Example URL `https://www.example.com/rain-cover` is a placeholder.
- Do not paste production library exports into this asset.
