# Shared template modules (GROWTH-007)

Public crawlable pages and author publish confirmation for snapshot sharing.
Never widen live `processes` / `steps` RLS for anon — snapshots only.

| Piece | Role |
|-------|------|
| `parse-category.ts` | URL segment ↔ allowlisted `TemplateCategory` |
| `view-public-template.ts` | `getBySlug` + once-per-view `template_viewed` |
| `snapshot-from-process.ts` | Walk owned process + nested includes into a public payload (no media) |
| `publish-confirmation.ts` | Confirmation preview, slug suggestion, category labels |
| `app/t/[category]/[slug].tsx` | Thin public Expo Router screen (brand, outline, CTA, OG) |
| `app/publish/[id].tsx` | Author publish confirmation + unpublish |

Design: [`docs/template-sharing.md`](../../../docs/template-sharing.md).
Events: [`docs/analytics-taxonomy.md`](../../../docs/analytics-taxonomy.md)
(`template_viewed`, `template_imported`). Privacy: never put titles/notes/step
text in analytics props.

## Ports

- `SharedTemplatePort` — `src/ports/shared-template.ts`
- Memory adapter — `src/adapters/memory/shared-template.ts` (`seedPublished` for tests/E2E)
- Wired in `src/di/container.ts` as `sharedTemplate`

## Publish confirmation (reckoner-8dw.19)

Authors must review exact title, notes, step bodies/notes/URLs, and nested
titles before `SharedTemplatePort.publishFromProcess`. Media stays excluded in
v1. Unpublish uses `SharedTemplatePort.unpublish` after `getBySourceProcess`.

## Public page (reckoner-8dw.17)

Import + `template_imported` is a follow-on (`reckoner-8dw.18`). CTA on the
public page hands off to `/early-access` with an opaque `template_id` query
(never checklist body in the URL).
