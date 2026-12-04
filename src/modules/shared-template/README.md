# Shared template modules (GROWTH-007)

Public crawlable pages, import handoff, and author publish confirmation for
snapshot sharing. Never widen live `processes` / `steps` RLS for anon —
snapshots only.

| Piece | Role |
|-------|------|
| `parse-category.ts` | URL segment ↔ allowlisted `TemplateCategory` |
| `view-public-template.ts` | `getBySlug` + once-per-view `template_viewed` |
| `import-public-template.ts` | `importToLibrary` + once-per-import analytics + pending handoff helpers |
| `snapshot-from-process.ts` | Walk owned process + nested includes into a public payload (no media) |
| `publish-confirmation.ts` | Confirmation preview, slug suggestion, category labels |
| `app/t/[category]/[slug].tsx` | Thin public Expo Router screen (brand, outline, CTA, OG) |
| `app/publish/[id].tsx` | Author publish confirmation + unpublish |

Design: [`docs/template-sharing.md`](../../../docs/template-sharing.md).
Events: [`docs/analytics-taxonomy.md`](../../../docs/analytics-taxonomy.md)
(`template_viewed`, `template_imported`). Privacy: never put titles/notes/step
text in analytics props.

## Ports / stores

- `SharedTemplatePort` — `src/ports/shared-template.ts`
- Memory adapter — `src/adapters/memory/shared-template.ts` (`seedPublished` for tests/E2E)
- Wired in `src/di/container.ts` as `sharedTemplate`
- Official seeds — `src/dev/official-shared-templates.ts` (photography / cycling /
  3d_printing, attribution Reckoner); DI calls `seedOfficialSharedTemplates`
- Optional SQL — `supabase/seed/official_shared_templates.sql`
- `pendingTemplateImport` — device-local opaque `template_id` (+ optional allowlisted
  category) across early-access/auth. Local adapter:
  `src/adapters/local/pending-template-import.ts`

## Import + auth handoff (reckoner-8dw.18)

```text
Signed-in CTA  → importPublicTemplate → library process + analytics
Signed-out CTA → pendingTemplateImport.save(opaque id)
               → /early-access?template_id=… (no checklist body in query)
               → /sign-in (preserves template_id)
               → interactive sign-in resumes import once
```

- `importPublicTemplate` calls `SharedTemplatePort.importToLibrary`, then emits
  one `template_imported` and one `process_created` per created process id
  (`source=template_import`). An import ledger prevents double-fire on remount.
- Resulting processes are normal editable rows owned by the importer.
- Session restore does **not** auto-import; only interactive sign-in / sign-up /
  OAuth completion calls `resumePendingTemplateImport`.

## Publish confirmation (reckoner-8dw.19)

Authors must review exact title, notes, step bodies/notes/URLs, and nested
titles before `SharedTemplatePort.publishFromProcess`. Media stays excluded in
v1. Unpublish uses `SharedTemplatePort.unpublish` after `getBySourceProcess`.
