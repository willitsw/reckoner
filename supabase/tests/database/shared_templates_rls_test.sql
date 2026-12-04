-- Shared template snapshot RLS. Run: npm run test:db
-- Anon reads published snapshots only; never live processes/steps/runs/media.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

-- Fixed users and rows. Signup trigger creates profiles.
insert into auth.users (id, email)
values
  ('a0111111-1111-4111-8111-111111111111', 'ada@example.com'),
  ('b0222222-2222-4222-8222-222222222222', 'bea@example.com');

-- Ada owns a private process (must stay invisible to anon).
insert into public.processes (id, owner_id, title)
values
  (
    'a0333333-3333-4333-8333-333333333333',
    'a0111111-1111-4111-8111-111111111111',
    'Ada private process'
  );

insert into public.steps (id, process_id, owner_id, position, kind, body)
values
  (
    'a0444444-4444-4444-8444-444444444444',
    'a0333333-3333-4333-8333-333333333333',
    'a0111111-1111-4111-8111-111111111111',
    'a0',
    'action',
    'Ada private step'
  );

insert into public.media_assets (
  id, owner_id, process_id, kind, storage_path, position
)
values
  (
    'a0555555-5555-4555-8555-555555555555',
    'a0111111-1111-4111-8111-111111111111',
    'a0333333-3333-4333-8333-333333333333',
    'image',
    'a0111111-1111-4111-8111-111111111111/a0555555-5555-4555-8555-555555555555',
    'a0'
  );

insert into public.runs (id, owner_id, process_id, status)
values
  (
    'a0666666-6666-4666-8666-666666666666',
    'a0111111-1111-4111-8111-111111111111',
    'a0333333-3333-4333-8333-333333333333',
    'in_progress'
  );

-- Snapshots: published, draft, unpublished (Ada); Bea's published for contrast.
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
  source_process_id,
  has_nested_include,
  root_key,
  payload
)
values
  (
    'a0700001-0001-4001-8001-000000000001',
    'a0111111-1111-4111-8111-111111111111',
    'photography',
    'camera-bag-pack-out',
    'Camera bag pack-out',
    'Public summary',
    'Ada',
    'published',
    timestamptz '2026-12-01 12:00:00+00',
    'a0333333-3333-4333-8333-333333333333',
    false,
    'root',
    '[
      {
        "key": "root",
        "title": "Camera bag pack-out",
        "notes": "Public summary",
        "steps": [
          {
            "body": "Pack body",
            "kind": "action",
            "optional": false,
            "notes": "",
            "url": null,
            "position": "a0",
            "childKey": null
          }
        ]
      }
    ]'::jsonb
  ),
  (
    'a0700002-0002-4002-8002-000000000002',
    'a0111111-1111-4111-8111-111111111111',
    'photography',
    'draft-only-pack',
    'Draft pack',
    'Not public yet',
    'Ada',
    'draft',
    null,
    'a0333333-3333-4333-8333-333333333333',
    false,
    'root',
    '[{"key":"root","title":"Draft pack","notes":"Not public yet","steps":[]}]'::jsonb
  ),
  (
    'a0700003-0003-4003-8003-000000000003',
    'a0111111-1111-4111-8111-111111111111',
    'cycling',
    'bike-tune-hidden',
    'Hidden tune',
    'Unpublished',
    'Ada',
    'unpublished',
    timestamptz '2026-11-01 12:00:00+00',
    null,
    false,
    'root',
    '[{"key":"root","title":"Hidden tune","notes":"Unpublished","steps":[]}]'::jsonb
  ),
  (
    'b0700004-0004-4004-8004-000000000004',
    'b0222222-2222-4222-8222-222222222222',
    'camping',
    'camp-setup',
    'Camp setup',
    'Bea public',
    'Bea',
    'published',
    timestamptz '2026-12-02 12:00:00+00',
    null,
    true,
    'root',
    '[
      {
        "key": "root",
        "title": "Camp setup",
        "notes": "Bea public",
        "steps": [
          {
            "body": "Pitch tent",
            "kind": "action",
            "optional": false,
            "notes": "",
            "url": null,
            "position": "a0",
            "childKey": "nested_1"
          }
        ]
      },
      {
        "key": "nested_1",
        "title": "Tent stakes",
        "notes": "",
        "steps": []
      }
    ]'::jsonb
  );

select ok(
  (select relrowsecurity from pg_class where oid = 'public.shared_templates'::regclass),
  'shared_templates has row level security'
);

select ok(
  (select relforcerowsecurity from pg_class where oid = 'public.shared_templates'::regclass),
  'shared_templates forces row level security'
);

-- ---------------------------------------------------------------------------
-- anon: published snapshots only; no live content; no private columns
-- ---------------------------------------------------------------------------

set local role anon;

select is(
  (select count(*)::integer from public.shared_templates),
  2,
  'anon reads exactly the published snapshots'
);

select ok(
  exists (
    select 1 from public.shared_templates where slug = 'camera-bag-pack-out'
  ),
  'anon can read Ada published snapshot'
);

select ok(
  exists (
    select 1 from public.shared_templates where slug = 'camp-setup'
  ),
  'anon can read Bea published snapshot'
);

select is_empty(
  $$select id from public.shared_templates
    where status in ('draft', 'unpublished')$$,
  'anon cannot read draft or unpublished snapshots'
);

select throws_ok(
  $$select source_process_id from public.shared_templates$$,
  '42501',
  'permission denied for table shared_templates',
  'anon cannot select source_process_id'
);

select throws_ok(
  $$select owner_id from public.shared_templates$$,
  '42501',
  'permission denied for table shared_templates',
  'anon cannot select owner_id'
);

select throws_ok(
  $$select id from public.processes$$,
  '42501',
  'permission denied for table processes',
  'anon cannot read processes'
);

select throws_ok(
  $$select id from public.steps$$,
  '42501',
  'permission denied for table steps',
  'anon cannot read steps'
);

select throws_ok(
  $$select id from public.runs$$,
  '42501',
  'permission denied for table runs',
  'anon cannot read runs'
);

select throws_ok(
  $$select id from public.media_assets$$,
  '42501',
  'permission denied for table media_assets',
  'anon cannot read media_assets'
);

-- ---------------------------------------------------------------------------
-- owner (Ada): publish / unpublish own snapshots
-- ---------------------------------------------------------------------------

set local role authenticated;

select set_config(
  'request.jwt.claim.sub',
  'a0111111-1111-4111-8111-111111111111',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"a0111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$insert into public.shared_templates (
      id, owner_id, category, slug, title, attribution_name, status, payload
    ) values (
      'a0700005-0005-4005-8005-000000000005',
      'a0111111-1111-4111-8111-111111111111',
      'makers',
      'bench-reset',
      'Bench reset',
      'Ada',
      'draft',
      '[{"key":"root","title":"Bench reset","notes":"","steps":[]}]'::jsonb
    )$$,
  'owner can insert own draft snapshot'
);

select lives_ok(
  $$update public.shared_templates
      set status = 'published',
          published_at = timestamptz '2026-12-04 12:00:00+00',
          updated_at = now()
    where id = 'a0700005-0005-4005-8005-000000000005'$$,
  'owner can publish own snapshot'
);

select is(
  (
    select status from public.shared_templates
    where id = 'a0700005-0005-4005-8005-000000000005'
  ),
  'published',
  'publish sets status to published'
);

select lives_ok(
  $$update public.shared_templates
      set status = 'unpublished', updated_at = now()
    where id = 'a0700005-0005-4005-8005-000000000005'$$,
  'owner can unpublish own snapshot'
);

select is(
  (
    select status from public.shared_templates
    where id = 'a0700005-0005-4005-8005-000000000005'
  ),
  'unpublished',
  'unpublish sets status to unpublished'
);

-- Owner still sees own unpublished + drafts.
select is(
  (
    select count(*)::integer from public.shared_templates
    where owner_id = 'a0111111-1111-4111-8111-111111111111'
  ),
  4,
  'owner can select own drafts and unpublished'
);

select ok(
  exists (
    select 1 from public.shared_templates
    where id = 'a0700005-0005-4005-8005-000000000005'
      and status = 'unpublished'
  ),
  'owner sees own unpublished bench-reset snapshot'
);

-- ---------------------------------------------------------------------------
-- other authenticated (Bea): cannot mutate Ada's snapshots
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claim.sub',
  'b0222222-2222-4222-8222-222222222222',
  true
);
select set_config(
  'request.jwt.claims',
  '{"sub":"b0222222-2222-4222-8222-222222222222","role":"authenticated"}',
  true
);

select is_empty(
  $$update public.shared_templates
      set title = 'hijacked'
    where id = 'a0700001-0001-4001-8001-000000000001'
    returning id$$,
  'other user cannot update another owner''s snapshot'
);

select throws_ok(
  $$update public.shared_templates
      set owner_id = 'a0111111-1111-4111-8111-111111111111'
    where id = 'b0700004-0004-4004-8004-000000000004'$$,
  '42501',
  'new row violates row-level security policy for table "shared_templates"',
  'owner cannot reassign owner_id to another user'
);

select throws_ok(
  $$insert into public.shared_templates (
      id, owner_id, category, slug, title, attribution_name, status, payload
    ) values (
      'b0700006-0006-4006-8006-000000000006',
      'a0111111-1111-4111-8111-111111111111',
      'other',
      'forged',
      'Forged',
      'Bea',
      'published',
      '[]'::jsonb
    )$$,
  '42501',
  'new row violates row-level security policy for table "shared_templates"',
  'cannot insert a snapshot owned by someone else'
);

select is_empty(
  $$delete from public.shared_templates
    where id = 'a0700001-0001-4001-8001-000000000001'
    returning id$$,
  'other user cannot delete another owner''s snapshot'
);

-- Bea can still read published (including Ada's published).
select ok(
  exists (
    select 1 from public.shared_templates where slug = 'camera-bag-pack-out'
  ),
  'authenticated can read another owner''s published snapshot'
);

select * from finish();

rollback;
