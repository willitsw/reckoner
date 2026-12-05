# Process modules

## Purpose

Editor and run-screen helpers for processes, steps, includes, and definition media (images, audio).

## Ports used

`ProcessRepository`, `RunRepository`, `MediaRepository`, `MediaUploadQueue`, `EntitlementPort` via `getContainer()`.

## Key files

- `order.ts` - fractional step position after a move (uses `src/domain/rank.ts`)
- `include-picker.tsx`, `create-and-attach-include.ts` - attach or create a nested process (cycle rules in `src/domain/include.ts`)
- `media-strip.tsx`, `pick-image.ts`, `filter-pending-media.ts` - images; uploads go through the queue
- `audio-strip.tsx`, `pick-audio.ts`, `play-definition-audio.ts`, `definition-audio-playback.ts` - audio; attached via `MediaRepository.attachAudio`, not queued
- `group-definition-media.ts`, `split-definition-media.ts` - media grouping helpers

## Tests

`tests/process.test.ts`, `tests/create-and-attach-include.test.ts`, `tests/definition-media.test.ts`, `tests/definition-audio-playback.test.ts`, `tests/pending-media-ui.test.ts`.

## Gotchas

- Recording and picking need device APIs (`expo-audio`, image picker); E2E skips audio (see `e2e/README.md`).
