# Public shared templates (GROWTH-007 / reckoner-8dw.17)

Public crawlable page at `/t/{category}/{slug}`. Loads only published snapshots
via `SharedTemplatePort` and emits `template_viewed` (pre_auth OK).

| Piece | Role |
|-------|------|
| `parse-category.ts` | URL segment ↔ allowlisted `TemplateCategory` |
| `view-public-template.ts` | `getBySlug` + once-per-view analytics |
| `app/t/[category]/[slug].tsx` | Thin Expo Router screen (brand, outline, CTA, OG) |

Design: [`docs/template-sharing.md`](../../../docs/template-sharing.md).
Events: [`docs/analytics-taxonomy.md`](../../../docs/analytics-taxonomy.md)
(`template_viewed`). Privacy: never put titles/notes/step text in analytics props.

## Ports

- `SharedTemplatePort` — `src/ports/shared-template.ts`
- Memory adapter — `src/adapters/memory/shared-template.ts` (`seedPublished` for tests/E2E)
- Wired in `src/di/container.ts` as `sharedTemplate`

Import + `template_imported` is a follow-on (`reckoner-8dw.18`). CTA on the
public page hands off to `/early-access` with an opaque `template_id` query
(never checklist body in the URL).
