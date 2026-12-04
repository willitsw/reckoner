-- Media bucket storage ACL ({owner_id}/ prefix). Run: supabase test db
-- Policies media_objects_* on storage.objects. Insert object rows directly
-- (no real upload). Deletes need storage.allow_delete_query (protect_delete).
begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

-- Fixed users so assertions stay readable. Signup trigger creates profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-4111-8111-111111111111', 'ada@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'bea@example.com');

-- Second bucket so cross-bucket denials are not vacuously true.
insert into storage.buckets (id, name, public)
values ('other', 'other', false)
on conflict (id) do nothing;

-- Plant rows as postgres (bypassrls) for read/update/delete denials.
insert into storage.objects (bucket_id, name)
values
  (
    'media',
    '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  ),
  (
    'other',
    '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  );

select results_eq(
  $$select id from storage.buckets where id = 'media'$$,
  array['media'],
  'media bucket exists from migration'
);

-- ---------------------------------------------------------------------------
-- anon is denied
-- ---------------------------------------------------------------------------

set local role anon;

select is_empty(
  $$select name from storage.objects where bucket_id = 'media'$$,
  'anon cannot read media objects'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values (
      'media',
      '11111111-1111-4111-8111-111111111111/dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    )$$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'anon cannot insert media objects'
);

select set_config('storage.allow_delete_query', 'true', true);

select is_empty(
  $$delete from storage.objects
    where bucket_id = 'media'
      and name = '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    returning name$$,
  'anon cannot delete media objects'
);

-- ---------------------------------------------------------------------------
-- authenticated as Ada
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);
-- Keep allow_delete_query for delete assertions below (Storage API sets this).
select set_config('storage.allow_delete_query', 'true', true);

-- Own prefix: insert / read / update / delete
select results_eq(
  $$insert into storage.objects (bucket_id, name)
    values (
      'media',
      '11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    )
    returning name$$,
  array['11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
  'can insert under own uuid prefix'
);

select results_eq(
  $$select name from storage.objects
    where bucket_id = 'media'
      and name = '11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  array['11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
  'can read object under own uuid prefix'
);

select results_eq(
  $$update storage.objects
    set metadata = '{"checked":true}'::jsonb
    where bucket_id = 'media'
      and name = '11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning metadata->>'checked'$$,
  array['true'],
  'can update object under own uuid prefix'
);

select results_eq(
  $$delete from storage.objects
    where bucket_id = 'media'
      and name = '11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning name$$,
  array['11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
  'can delete object under own uuid prefix'
);

-- Other user's uuid prefix
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values (
      'media',
      '22222222-2222-4222-8222-222222222222/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    )$$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'cannot insert under another user uuid prefix'
);

select is_empty(
  $$select name from storage.objects
    where bucket_id = 'media'
      and name = '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$$,
  'cannot read another user uuid prefix'
);

select is_empty(
  $$update storage.objects
    set metadata = '{"hacked":true}'::jsonb
    where bucket_id = 'media'
      and name = '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    returning name$$,
  'cannot update another user uuid prefix'
);

select is_empty(
  $$delete from storage.objects
    where bucket_id = 'media'
      and name = '22222222-2222-4222-8222-222222222222/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    returning name$$,
  'cannot delete another user uuid prefix'
);

-- Different bucket (same path shape) — media_* policies require bucket_id = 'media'
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values (
      'other',
      '11111111-1111-4111-8111-111111111111/ffffffff-ffff-4fff-8fff-ffffffffffff'
    )$$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'cannot insert into a different bucket via media policies'
);

select is_empty(
  $$select name from storage.objects
    where bucket_id = 'other'
      and name = '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-cccccccccccc'$$,
  'cannot read objects in a different bucket via media policies'
);

select is_empty(
  $$update storage.objects
    set metadata = '{"hacked":true}'::jsonb
    where bucket_id = 'other'
      and name = '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    returning name$$,
  'cannot update objects in a different bucket via media policies'
);

select is_empty(
  $$delete from storage.objects
    where bucket_id = 'other'
      and name = '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    returning name$$,
  'cannot delete objects in a different bucket via media policies'
);

-- WITH CHECK: cannot move own object under another user's prefix
select results_eq(
  $$insert into storage.objects (bucket_id, name)
    values (
      'media',
      '11111111-1111-4111-8111-111111111111/99999999-9999-4999-8999-999999999999'
    )
    returning name$$,
  array['11111111-1111-4111-8111-111111111111/99999999-9999-4999-8999-999999999999'],
  'seed object for rename denial'
);

select throws_ok(
  $$update storage.objects
    set name = '22222222-2222-4222-8222-222222222222/99999999-9999-4999-8999-999999999999'
    where bucket_id = 'media'
      and name = '11111111-1111-4111-8111-111111111111/99999999-9999-4999-8999-999999999999'$$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'cannot rename object into another user uuid prefix'
);

select * from finish();
rollback;
