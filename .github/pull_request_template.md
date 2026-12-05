## Bead

<!-- Required: the bd issue this closes or advances, e.g. reckoner-abc.1 -->

## What changed

## Test coverage

<!-- Behavior changes: name the failing-first test(s) in tests/, supabase/tests/database, or e2e/. -->
<!-- No new test? Say why (e.g. docs only, harness cannot reach it) and note it on the bead. -->

## Verification

<!-- Rows from docs/verification.md that apply. Mark what you could not run (Docker, simulator). -->

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run docs:check`
- [ ] `npm test`
- [ ] `npm run test:db` (if `supabase/` changed)
- [ ] `npm run test:e2e:web` (if `app/` or `testID`s changed)
- [ ] Maestro (if native-only paths changed)
