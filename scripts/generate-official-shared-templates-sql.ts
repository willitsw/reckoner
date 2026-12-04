/**
 * Emit SQL to upsert official Reckoner public snapshots into shared_templates.
 *
 * Usage:
 *   npx tsx scripts/generate-official-shared-templates-sql.ts > supabase/seed/official_shared_templates.sql
 *
 * Offline memory seeding (preferred for local/dev) lives in
 * `src/dev/official-shared-templates.ts` and is wired from DI.
 */
import {
  OFFICIAL_PUBLIC_TEMPLATES,
  OFFICIAL_RECKONER_ATTRIBUTION,
  buildOfficialSeedInput,
  officialTemplatePublicPath,
} from '../src/dev/official-shared-templates';

/** Stable UUIDs for DB rows (memory adapter uses string ids). */
const SQL_IDS: Record<string, string> = {
  'photography/camera-bag-pack-out': 'a1000000-0000-4000-8000-000000000001',
  'cycling/bike-tune-up': 'a1000000-0000-4000-8000-000000000002',
  '3d_printing/printer-maintenance': 'a1000000-0000-4000-8000-000000000003',
};

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlJson(value: unknown): string {
  return sqlString(JSON.stringify(value));
}

const lines: string[] = [];
lines.push(`-- Official Reckoner public snapshots (reckoner-8dw.16).`);
lines.push(`-- Generated from LAUNCH_TEMPLATES / official-shared-templates.`);
lines.push(`-- Regenerate: npx tsx scripts/generate-official-shared-templates-sql.ts > supabase/seed/official_shared_templates.sql`);
lines.push(`--`);
lines.push(`-- Requires a profiles row for the Reckoner publisher.`);
lines.push(`-- Replace the uuid in _official_seed_owner before applying (service_role / migration role).`);
lines.push(`-- Offline/dev: prefer seedOfficialSharedTemplates() on the memory adapter (wired in DI).`);
lines.push(`--`);
lines.push(`-- Public URLs:`);
for (const def of OFFICIAL_PUBLIC_TEMPLATES) {
  lines.push(`--   ${officialTemplatePublicPath(def.category, def.slug)}`);
}
lines.push(``);
lines.push(`begin;`);
lines.push(``);
lines.push(`-- Replace this uuid with the Reckoner system profile before applying.`);
lines.push(`create temporary table _official_seed_owner (id uuid primary key);`);
lines.push(`insert into _official_seed_owner (id)`);
lines.push(`values ('00000000-0000-4000-8000-0000000000aa'::uuid);`);
lines.push(``);

for (const def of OFFICIAL_PUBLIC_TEMPLATES) {
  const input = buildOfficialSeedInput(def);
  const id = SQL_IDS[`${def.category}/${def.slug}`];
  if (!id) throw new Error(`Missing SQL id for ${def.category}/${def.slug}`);

  lines.push(`-- ${def.category}/${def.slug} (memory id ${def.id})`);
  lines.push(`insert into public.shared_templates (`);
  lines.push(`  id,`);
  lines.push(`  owner_id,`);
  lines.push(`  category,`);
  lines.push(`  slug,`);
  lines.push(`  title,`);
  lines.push(`  notes,`);
  lines.push(`  attribution_name,`);
  lines.push(`  status,`);
  lines.push(`  published_at,`);
  lines.push(`  updated_at,`);
  lines.push(`  has_nested_include,`);
  lines.push(`  root_key,`);
  lines.push(`  payload`);
  lines.push(`)`);
  lines.push(`select`);
  lines.push(`  ${sqlString(id)}::uuid,`);
  lines.push(`  owner.id,`);
  lines.push(`  ${sqlString(input.category)},`);
  lines.push(`  ${sqlString(input.slug)},`);
  lines.push(`  ${sqlString(input.title ?? '')},`);
  lines.push(`  ${sqlString(input.notes ?? '')},`);
  lines.push(`  ${sqlString(OFFICIAL_RECKONER_ATTRIBUTION)},`);
  lines.push(`  'published',`);
  lines.push(`  now(),`);
  lines.push(`  now(),`);
  lines.push(`  ${input.hasNestedInclude ? 'true' : 'false'},`);
  lines.push(`  ${sqlString(input.rootKey ?? 'root')},`);
  lines.push(`  ${sqlJson(input.processes)}::jsonb`);
  lines.push(`from _official_seed_owner as owner`);
  lines.push(`on conflict (category, slug) do update set`);
  lines.push(`  title = excluded.title,`);
  lines.push(`  notes = excluded.notes,`);
  lines.push(`  attribution_name = excluded.attribution_name,`);
  lines.push(`  status = 'published',`);
  lines.push(`  published_at = coalesce(public.shared_templates.published_at, excluded.published_at),`);
  lines.push(`  updated_at = now(),`);
  lines.push(`  has_nested_include = excluded.has_nested_include,`);
  lines.push(`  root_key = excluded.root_key,`);
  lines.push(`  payload = excluded.payload;`);
  lines.push(``);
}

lines.push(`commit;`);
lines.push(``);

process.stdout.write(lines.join('\n'));
