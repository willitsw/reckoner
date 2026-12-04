-- Official Reckoner public snapshots (reckoner-8dw.16).
-- Generated from LAUNCH_TEMPLATES / official-shared-templates.
-- Regenerate: npx tsx scripts/generate-official-shared-templates-sql.ts > supabase/seed/official_shared_templates.sql
--
-- Requires a profiles row for the Reckoner publisher.
-- Replace the uuid in _official_seed_owner before applying (service_role / migration role).
-- Offline/dev: prefer seedOfficialSharedTemplates() on the memory adapter (wired in DI).
--
-- Public URLs:
--   /t/photography/camera-bag-pack-out
--   /t/cycling/bike-tune-up
--   /t/3d-printing/printer-maintenance

begin;

-- Replace this uuid with the Reckoner system profile before applying.
create temporary table _official_seed_owner (id uuid primary key);
insert into _official_seed_owner (id)
values ('00000000-0000-4000-8000-0000000000aa'::uuid);

-- photography/camera-bag-pack-out (memory id tmpl_official_photography_camera-bag-pack-out)
insert into public.shared_templates (
  id,
  owner_id,
  category,
  slug,
  title,
  notes,
  attribution_name,
  status,
  published_at,
  updated_at,
  has_nested_include,
  root_key,
  payload
)
select
  'a1000000-0000-4000-8000-000000000001'::uuid,
  owner.id,
  'photography',
  'camera-bag-pack-out',
  'Camera bag pack-out',
  'Weekend shoot kit. Nested body check stays live everywhere you include it.',
  'Reckoner',
  'published',
  now(),
  now(),
  true,
  'root',
  '[{"key":"root","title":"Camera bag pack-out","notes":"Weekend shoot kit. Nested body check stays live everywhere you include it.","steps":[{"body":"Power and media","kind":"heading","optional":false,"notes":"","url":null,"position":"V","childKey":null},{"body":"Charge spare batteries","kind":"action","optional":false,"notes":"","url":null,"position":"k","childKey":null},{"body":"Pack spare cards in labeled pouch","kind":"action","optional":false,"notes":"","url":null,"position":"s","childKey":null},{"body":"Body and glass","kind":"heading","optional":false,"notes":"","url":null,"position":"w","childKey":null},{"body":"Camera body check","kind":"action","optional":false,"notes":"","url":null,"position":"y","childKey":"camera-body"},{"body":"Pack 35mm and 85mm","kind":"action","optional":false,"notes":"","url":null,"position":"z","childKey":null},{"body":"Toss microfiber cloth","kind":"action","optional":true,"notes":"","url":null,"position":"zV","childKey":null},{"body":"Weather cover for forecast rain","kind":"action","optional":true,"notes":"","url":null,"position":"zk","childKey":null},{"body":"Strap, release, and lens caps before you leave","kind":"note","optional":false,"notes":"","url":null,"position":"zs","childKey":null}]},{"key":"camera-body","title":"Camera body check","notes":"Reusable readiness check before the body goes in the bag.","steps":[{"body":"Before mounting","kind":"heading","optional":false,"notes":"","url":null,"position":"V","childKey":null},{"body":"Insert charged battery","kind":"action","optional":false,"notes":"","url":null,"position":"k","childKey":null},{"body":"Confirm card has space","kind":"action","optional":false,"notes":"Format only if you already offloaded.","url":null,"position":"s","childKey":null},{"body":"Wipe sensor / rear element","kind":"action","optional":true,"notes":"","url":null,"position":"w","childKey":null},{"body":"Attach preferred lens","kind":"action","optional":false,"notes":"","url":null,"position":"y","childKey":null},{"body":"Confirm dial mode and ISO for the shoot","kind":"note","optional":false,"notes":"","url":null,"position":"z","childKey":null}]}]'::jsonb
from _official_seed_owner as owner
on conflict (category, slug) do update set
  title = excluded.title,
  notes = excluded.notes,
  attribution_name = excluded.attribution_name,
  status = 'published',
  published_at = coalesce(public.shared_templates.published_at, excluded.published_at),
  updated_at = now(),
  has_nested_include = excluded.has_nested_include,
  root_key = excluded.root_key,
  payload = excluded.payload;

-- cycling/bike-tune-up (memory id tmpl_official_cycling_bike-tune-up)
insert into public.shared_templates (
  id,
  owner_id,
  category,
  slug,
  title,
  notes,
  attribution_name,
  status,
  published_at,
  updated_at,
  has_nested_include,
  root_key,
  payload
)
select
  'a1000000-0000-4000-8000-000000000002'::uuid,
  owner.id,
  'cycling',
  'bike-tune-up',
  'Bike tune-up',
  'Pre-ride checklist before a long ride.',
  'Reckoner',
  'published',
  now(),
  now(),
  false,
  'root',
  '[{"key":"root","title":"Bike tune-up","notes":"Pre-ride checklist before a long ride.","steps":[{"body":"Safety first","kind":"heading","optional":false,"notes":"","url":null,"position":"V","childKey":null},{"body":"Check tire pressure to preferred PSI","kind":"action","optional":false,"notes":"","url":null,"position":"k","childKey":null},{"body":"Inspect brake pads and lever feel","kind":"action","optional":false,"notes":"","url":null,"position":"s","childKey":null},{"body":"Wipe and lube chain","kind":"action","optional":false,"notes":"","url":null,"position":"w","childKey":null},{"body":"Spin wheels; true if needed","kind":"action","optional":true,"notes":"","url":null,"position":"y","childKey":null},{"body":"Test gears under load","kind":"action","optional":false,"notes":"","url":null,"position":"z","childKey":null},{"body":"Fill bottle and pack multi-tool + tube","kind":"note","optional":false,"notes":"","url":null,"position":"zV","childKey":null}]}]'::jsonb
from _official_seed_owner as owner
on conflict (category, slug) do update set
  title = excluded.title,
  notes = excluded.notes,
  attribution_name = excluded.attribution_name,
  status = 'published',
  published_at = coalesce(public.shared_templates.published_at, excluded.published_at),
  updated_at = now(),
  has_nested_include = excluded.has_nested_include,
  root_key = excluded.root_key,
  payload = excluded.payload;

-- 3d_printing/printer-maintenance (memory id tmpl_official_3d_printing_printer-maintenance)
insert into public.shared_templates (
  id,
  owner_id,
  category,
  slug,
  title,
  notes,
  attribution_name,
  status,
  published_at,
  updated_at,
  has_nested_include,
  root_key,
  payload
)
select
  'a1000000-0000-4000-8000-000000000003'::uuid,
  owner.id,
  '3d_printing',
  'printer-maintenance',
  '3D printer maintenance',
  'Run between prints so the next job starts clean.',
  'Reckoner',
  'published',
  now(),
  now(),
  false,
  'root',
  '[{"key":"root","title":"3D printer maintenance","notes":"Run between prints so the next job starts clean.","steps":[{"body":"Cold checks","kind":"heading","optional":false,"notes":"","url":null,"position":"V","childKey":null},{"body":"Clear bed of debris and old adhesive","kind":"action","optional":false,"notes":"","url":null,"position":"k","childKey":null},{"body":"Check nozzle for stringing or clogs","kind":"action","optional":false,"notes":"","url":null,"position":"s","childKey":null},{"body":"Re-level bed","kind":"action","optional":false,"notes":"","url":null,"position":"w","childKey":null},{"body":"Dry filament if the air is humid","kind":"action","optional":true,"notes":"","url":null,"position":"y","childKey":null},{"body":"Run a small calibration cube","kind":"action","optional":true,"notes":"","url":null,"position":"z","childKey":null},{"body":"Note filament and nozzle size for the next job","kind":"note","optional":false,"notes":"","url":null,"position":"zV","childKey":null}]}]'::jsonb
from _official_seed_owner as owner
on conflict (category, slug) do update set
  title = excluded.title,
  notes = excluded.notes,
  attribution_name = excluded.attribution_name,
  status = 'published',
  published_at = coalesce(public.shared_templates.published_at, excluded.published_at),
  updated_at = now(),
  has_nested_include = excluded.has_nested_include,
  root_key = excluded.root_key,
  payload = excluded.payload;

commit;
