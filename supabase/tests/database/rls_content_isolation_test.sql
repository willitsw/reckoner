-- RLS owner isolation for content tables. Run: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(35);

-- Fixed users and rows so assertions stay readable. Signup trigger creates profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-4111-8111-111111111111', 'ada@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'bea@example.com');

-- Ada owns one of each content row; Bea owns a second set for with-check updates.
insert into public.processes (id, owner_id, title)
values
  ('a3333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Ada process'),
  ('b3333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 'Bea process');

insert into public.steps (id, process_id, owner_id, position, kind, body)
values
  (
    'a4444444-4444-4444-8444-444444444444',
    'a3333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    'a0',
    'action',
    'Ada step'
  ),
  (
    'b4444444-4444-4444-8444-444444444444',
    'b3333333-3333-4333-8333-333333333333',
    '22222222-2222-4222-8222-222222222222',
    'a0',
    'action',
    'Bea step'
  );

insert into public.media_assets (
  id, owner_id, process_id, kind, storage_path, position
)
values
  (
    'a5555555-5555-4555-8555-555555555555',
    '11111111-1111-4111-8111-111111111111',
    'a3333333-3333-4333-8333-333333333333',
    'image',
    '11111111-1111-4111-8111-111111111111/a5555555-5555-4555-8555-555555555555',
    'a0'
  ),
  (
    'b5555555-5555-4555-8555-555555555555',
    '22222222-2222-4222-8222-222222222222',
    'b3333333-3333-4333-8333-333333333333',
    'image',
    '22222222-2222-4222-8222-222222222222/b5555555-5555-4555-8555-555555555555',
    'a0'
  );

insert into public.runs (id, owner_id, process_id, status)
values
  (
    'a6666666-6666-4666-8666-666666666666',
    '11111111-1111-4111-8111-111111111111',
    'a3333333-3333-4333-8333-333333333333',
    'in_progress'
  ),
  (
    'b6666666-6666-4666-8666-666666666666',
    '22222222-2222-4222-8222-222222222222',
    'b3333333-3333-4333-8333-333333333333',
    'in_progress'
  );

insert into public.run_checks (
  id, owner_id, run_id, step_id, occurrence_path
)
values
  (
    'a7777777-7777-4777-8777-777777777777',
    '11111111-1111-4111-8111-111111111111',
    'a6666666-6666-4666-8666-666666666666',
    'a4444444-4444-4444-8444-444444444444',
    '/a4444444-4444-4444-8444-444444444444'
  ),
  (
    'b7777777-7777-4777-8777-777777777777',
    '22222222-2222-4222-8222-222222222222',
    'b6666666-6666-4666-8666-666666666666',
    'b4444444-4444-4444-8444-444444444444',
    '/b4444444-4444-4444-8444-444444444444'
  );

-- ---------------------------------------------------------------------------
-- anon: no table grants
-- ---------------------------------------------------------------------------

set local role anon;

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
  $$select id from public.media_assets$$,
  '42501',
  'permission denied for table media_assets',
  'anon cannot read media_assets'
);

select throws_ok(
  $$select id from public.runs$$,
  '42501',
  'permission denied for table runs',
  'anon cannot read runs'
);

select throws_ok(
  $$select id from public.run_checks$$,
  '42501',
  'permission denied for table run_checks',
  'anon cannot read run_checks'
);

-- ---------------------------------------------------------------------------
-- authenticated as Bea: cannot touch Ada's rows; cannot forge ownership
-- ---------------------------------------------------------------------------

set local role authenticated;

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',
  true
);

-- processes ------------------------------------------------------------------

select is_empty(
  $$select id from public.processes
    where id = 'a3333333-3333-4333-8333-333333333333'$$,
  'processes: cannot select another owner''s row'
);

select throws_ok(
  $$insert into public.processes (id, owner_id, title)
    values (
      'c3333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'forged'
    )$$,
  '42501',
  'new row violates row-level security policy for table "processes"',
  'processes: cannot insert a row owned by someone else'
);

select is_empty(
  $$update public.processes
    set title = 'nope'
    where id = 'a3333333-3333-4333-8333-333333333333'
    returning id$$,
  'processes: cannot update another owner''s row'
);

select throws_ok(
  $$update public.processes
    set owner_id = '11111111-1111-4111-8111-111111111111'
    where id = 'b3333333-3333-4333-8333-333333333333'$$,
  '42501',
  'new row violates row-level security policy for table "processes"',
  'processes: cannot reassign owner_id'
);

select throws_ok(
  $$update public.processes
    set updated_by = '11111111-1111-4111-8111-111111111111'
    where id = 'b3333333-3333-4333-8333-333333333333'$$,
  '42501',
  'new row violates row-level security policy for table "processes"',
  'processes: cannot set updated_by to another user'
);

select is_empty(
  $$delete from public.processes
    where id = 'a3333333-3333-4333-8333-333333333333'
    returning id$$,
  'processes: cannot delete another owner''s row'
);

-- steps ----------------------------------------------------------------------

select is_empty(
  $$select id from public.steps
    where id = 'a4444444-4444-4444-8444-444444444444'$$,
  'steps: cannot select another owner''s row'
);

-- Owner is copied from process; WITH CHECK still rejects another user's created_by.
-- Cross-owner process_id also fails (invoker trigger cannot see Ada's process).
select throws_ok(
  $$insert into public.steps (
      id, process_id, owner_id, created_by, position, kind, body
    ) values (
      'c4444444-4444-4444-8444-444444444444',
      'b3333333-3333-4333-8333-333333333333',
      '22222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      'a1',
      'action',
      'forged'
    )$$,
  '42501',
  'new row violates row-level security policy for table "steps"',
  'steps: cannot insert a row owned by someone else'
);

select is_empty(
  $$update public.steps
    set body = 'nope'
    where id = 'a4444444-4444-4444-8444-444444444444'
    returning id$$,
  'steps: cannot update another owner''s row'
);

select throws_ok(
  $$update public.steps
    set owner_id = '11111111-1111-4111-8111-111111111111'
    where id = 'b4444444-4444-4444-8444-444444444444'$$,
  '42501',
  'new row violates row-level security policy for table "steps"',
  'steps: cannot reassign owner_id'
);

select throws_ok(
  $$update public.steps
    set updated_by = '11111111-1111-4111-8111-111111111111'
    where id = 'b4444444-4444-4444-8444-444444444444'$$,
  '42501',
  'new row violates row-level security policy for table "steps"',
  'steps: cannot set updated_by to another user'
);

select is_empty(
  $$delete from public.steps
    where id = 'a4444444-4444-4444-8444-444444444444'
    returning id$$,
  'steps: cannot delete another owner''s row'
);

-- media_assets ---------------------------------------------------------------

select is_empty(
  $$select id from public.media_assets
    where id = 'a5555555-5555-4555-8555-555555555555'$$,
  'media_assets: cannot select another owner''s row'
);

select throws_ok(
  $$insert into public.media_assets (
      id, owner_id, process_id, created_by, kind, storage_path, position
    ) values (
      'c5555555-5555-4555-8555-555555555555',
      '22222222-2222-4222-8222-222222222222',
      'b3333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'image',
      '22222222-2222-4222-8222-222222222222/c5555555-5555-4555-8555-555555555555',
      'a1'
    )$$,
  '42501',
  'new row violates row-level security policy for table "media_assets"',
  'media_assets: cannot insert a row owned by someone else'
);

select is_empty(
  $$update public.media_assets
    set caption = 'nope'
    where id = 'a5555555-5555-4555-8555-555555555555'
    returning id$$,
  'media_assets: cannot update another owner''s row'
);

select throws_ok(
  $$update public.media_assets
    set owner_id = '11111111-1111-4111-8111-111111111111'
    where id = 'b5555555-5555-4555-8555-555555555555'$$,
  '42501',
  'new row violates row-level security policy for table "media_assets"',
  'media_assets: cannot reassign owner_id'
);

select throws_ok(
  $$update public.media_assets
    set updated_by = '11111111-1111-4111-8111-111111111111'
    where id = 'b5555555-5555-4555-8555-555555555555'$$,
  '42501',
  'new row violates row-level security policy for table "media_assets"',
  'media_assets: cannot set updated_by to another user'
);

select is_empty(
  $$delete from public.media_assets
    where id = 'a5555555-5555-4555-8555-555555555555'
    returning id$$,
  'media_assets: cannot delete another owner''s row'
);

-- runs -----------------------------------------------------------------------

select is_empty(
  $$select id from public.runs
    where id = 'a6666666-6666-4666-8666-666666666666'$$,
  'runs: cannot select another owner''s row'
);

select throws_ok(
  $$insert into public.runs (id, owner_id, process_id, created_by, status)
    values (
      'c6666666-6666-4666-8666-666666666666',
      '22222222-2222-4222-8222-222222222222',
      'b3333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'discarded'
    )$$,
  '42501',
  'new row violates row-level security policy for table "runs"',
  'runs: cannot insert a row owned by someone else'
);

select is_empty(
  $$update public.runs
    set status = 'discarded'
    where id = 'a6666666-6666-4666-8666-666666666666'
    returning id$$,
  'runs: cannot update another owner''s row'
);

select throws_ok(
  $$update public.runs
    set owner_id = '11111111-1111-4111-8111-111111111111'
    where id = 'b6666666-6666-4666-8666-666666666666'$$,
  '42501',
  'new row violates row-level security policy for table "runs"',
  'runs: cannot reassign owner_id'
);

select throws_ok(
  $$update public.runs
    set updated_by = '11111111-1111-4111-8111-111111111111'
    where id = 'b6666666-6666-4666-8666-666666666666'$$,
  '42501',
  'new row violates row-level security policy for table "runs"',
  'runs: cannot set updated_by to another user'
);

select is_empty(
  $$delete from public.runs
    where id = 'a6666666-6666-4666-8666-666666666666'
    returning id$$,
  'runs: cannot delete another owner''s row'
);

-- run_checks -----------------------------------------------------------------

select is_empty(
  $$select id from public.run_checks
    where id = 'a7777777-7777-4777-8777-777777777777'$$,
  'run_checks: cannot select another owner''s row'
);

select throws_ok(
  $$insert into public.run_checks (
      id, owner_id, run_id, step_id, created_by, occurrence_path
    ) values (
      'c7777777-7777-4777-8777-777777777777',
      '22222222-2222-4222-8222-222222222222',
      'b6666666-6666-4666-8666-666666666666',
      'b4444444-4444-4444-8444-444444444444',
      '11111111-1111-4111-8111-111111111111',
      '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/b4444444-4444-4444-8444-444444444444'
    )$$,
  '42501',
  'new row violates row-level security policy for table "run_checks"',
  'run_checks: cannot insert a row owned by someone else'
);

select is_empty(
  $$update public.run_checks
    set checked_at = now()
    where id = 'a7777777-7777-4777-8777-777777777777'
    returning id$$,
  'run_checks: cannot update another owner''s row'
);

select throws_ok(
  $$update public.run_checks
    set owner_id = '11111111-1111-4111-8111-111111111111'
    where id = 'b7777777-7777-4777-8777-777777777777'$$,
  '42501',
  'new row violates row-level security policy for table "run_checks"',
  'run_checks: cannot reassign owner_id'
);

select throws_ok(
  $$update public.run_checks
    set updated_by = '11111111-1111-4111-8111-111111111111'
    where id = 'b7777777-7777-4777-8777-777777777777'$$,
  '42501',
  'new row violates row-level security policy for table "run_checks"',
  'run_checks: cannot set updated_by to another user'
);

select is_empty(
  $$delete from public.run_checks
    where id = 'a7777777-7777-4777-8777-777777777777'
    returning id$$,
  'run_checks: cannot delete another owner''s row'
);

select * from finish();
rollback;
