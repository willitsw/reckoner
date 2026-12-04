-- Server-side guard triggers. Run against local Supabase: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

-- Fixed users so assertions stay readable. Signup trigger creates profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-4111-8111-111111111111', 'ada@example.com'),
  ('22222222-2222-4222-8222-222222222222', 'bea@example.com');

insert into public.processes (id, owner_id, title)
values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Ada root'),
  ('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', 'Ada child'),
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', 'Ada other'),
  ('66666666-6666-4666-8666-666666666666', '22222222-2222-4222-8222-222222222222', 'Bea process'),
  ('77777777-7777-4777-8777-777777777777', '11111111-1111-4111-8111-111111111111', 'Soft-deleted'),
  ('88888888-8888-4888-8888-888888888888', '11111111-1111-4111-8111-111111111111', 'Cycle A'),
  ('99999999-9999-4999-8999-999999999999', '11111111-1111-4111-8111-111111111111', 'Cycle B');

update public.processes
set deleted_at = now()
where id = '77777777-7777-4777-8777-777777777777';

-- ---------------------------------------------------------------------------
-- private.guard_step_include
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a1111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'a0',
      'action',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    )$$,
  '23503',
  'include_target_not_found',
  'include rejects an unknown child process'
);

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a2222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'a0',
      'action',
      '77777777-7777-4777-8777-777777777777'
    )$$,
  '23514',
  'include_deleted',
  'include rejects a soft-deleted target'
);

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a3333333-3333-4333-8333-333333333333',
      '33333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'a0',
      'action',
      '66666666-6666-4666-8666-666666666666'
    )$$,
  '23514',
  'include_owner',
  'include rejects a cross-owner target'
);

insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
values (
  'a4444444-4444-4444-8444-444444444444',
  '88888888-8888-4888-8888-888888888888',
  '11111111-1111-4111-8111-111111111111',
  'a0',
  'action',
  '99999999-9999-4999-8999-999999999999'
);

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a5555555-5555-4555-8555-555555555555',
      '99999999-9999-4999-8999-999999999999',
      '11111111-1111-4111-8111-111111111111',
      'a0',
      'action',
      '88888888-8888-4888-8888-888888888888'
    )$$,
  '23514',
  'include_cycle',
  'include rejects a cycle'
);

-- Chain of 16 edges under depth root so attaching it would exceed depth 16.
insert into public.processes (id, owner_id, title)
select
  ('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '11111111-1111-4111-8111-111111111111',
  'depth-' || i
from generate_series(0, 16) as g(i);

insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
select
  ('e0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  ('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '11111111-1111-4111-8111-111111111111',
  'a0',
  'action',
  ('d0000000-0000-4000-8000-' || lpad((i + 1)::text, 12, '0'))::uuid
from generate_series(0, 15) as g(i);

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a6666666-6666-4666-8666-666666666666',
      '33333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'a0',
      'action',
      'd0000000-0000-4000-8000-000000000000'
    )$$,
  '23514',
  'include_depth',
  'include rejects a graph deeper than 15 below the child'
);

select lives_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind, child_process_id)
    values (
      'a7777777-7777-4777-8777-777777777777',
      '33333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'a1',
      'action',
      '44444444-4444-4444-8444-444444444444'
    )$$,
  'include accepts a same-owner live child'
);

-- ---------------------------------------------------------------------------
-- private.copy_owner_from_process
-- ---------------------------------------------------------------------------

select results_eq(
  $$insert into public.steps (id, process_id, owner_id, position, kind)
      values (
        'b1111111-1111-4111-8111-111111111111',
        '33333333-3333-4333-8333-333333333333',
        '22222222-2222-4222-8222-222222222222',
        'b0',
        'action'
      )
      returning owner_id$$,
  $$values ('11111111-1111-4111-8111-111111111111'::uuid)$$,
  'steps owner_id is overwritten from the parent process'
);

select throws_ok(
  $$insert into public.steps (id, process_id, owner_id, position, kind)
    values (
      'b2222222-2222-4222-8222-222222222222',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '11111111-1111-4111-8111-111111111111',
      'b0',
      'action'
    )$$,
  '23503',
  'process_not_found',
  'steps reject an unknown process_id'
);

select results_eq(
  $$insert into public.media_assets (
        id, owner_id, process_id, kind, storage_path, position
      )
      values (
        'c1111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        '33333333-3333-4333-8333-333333333333',
        'image',
        '11111111-1111-4111-8111-111111111111/c1111111-1111-4111-8111-111111111111',
        'm0'
      )
      returning owner_id$$,
  $$values ('11111111-1111-4111-8111-111111111111'::uuid)$$,
  'media_assets owner_id is overwritten from the parent process'
);

select throws_ok(
  $$insert into public.media_assets (
      id, owner_id, process_id, kind, storage_path, position
    )
    values (
      'c2222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'image',
      'path',
      'm0'
    )$$,
  '23503',
  'process_not_found',
  'media_assets reject an unknown process_id'
);

select results_eq(
  $$insert into public.runs (id, owner_id, process_id, status)
      values (
        'f1111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        '33333333-3333-4333-8333-333333333333',
        'in_progress'
      )
      returning owner_id$$,
  $$values ('11111111-1111-4111-8111-111111111111'::uuid)$$,
  'runs owner_id is overwritten from the parent process'
);

select throws_ok(
  $$insert into public.runs (id, owner_id, process_id, status)
    values (
      'f2222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'in_progress'
    )$$,
  '23503',
  'process_not_found',
  'runs reject an unknown process_id'
);

-- ---------------------------------------------------------------------------
-- private.guard_media_parent
-- ---------------------------------------------------------------------------

insert into public.steps (id, process_id, owner_id, position, kind)
values
  (
    'b3333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444',
    '11111111-1111-4111-8111-111111111111',
    's0',
    'action'
  ),
  (
    'b4444444-4444-4444-8444-444444444444',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    's1',
    'action'
  );

select throws_ok(
  $$insert into public.media_assets (
      id, owner_id, process_id, step_id, kind, storage_path, position
    )
    values (
      'c3333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'image',
      'path',
      'm0'
    )$$,
  '23503',
  'step_not_found',
  'media rejects an unknown step_id'
);

select throws_ok(
  $$insert into public.media_assets (
      id, owner_id, process_id, step_id, kind, storage_path, position
    )
    values (
      'c4444444-4444-4444-8444-444444444444',
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      'b3333333-3333-4333-8333-333333333333',
      'image',
      'path',
      'm0'
    )$$,
  '23514',
  'media_step_process_mismatch',
  'media rejects a step from another process'
);

select lives_ok(
  $$insert into public.media_assets (
      id, owner_id, process_id, step_id, kind, storage_path, position
    )
    values (
      'c5555555-5555-4555-8555-555555555555',
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333333',
      'b4444444-4444-4444-8444-444444444444',
      'image',
      '11111111-1111-4111-8111-111111111111/c5555555-5555-4555-8555-555555555555',
      'm1'
    )$$,
  'media accepts a step that belongs to the same process'
);

-- ---------------------------------------------------------------------------
-- private.prepare_run_check
-- ---------------------------------------------------------------------------

insert into public.steps (id, process_id, owner_id, position, kind, body)
values
  (
    'b5555555-5555-4555-8555-555555555555',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    'h0',
    'heading',
    'Heading'
  ),
  (
    'b6666666-6666-4666-8666-666666666666',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    'n0',
    'note',
    'Note'
  ),
  (
    'b7777777-7777-4777-8777-777777777777',
    '66666666-6666-4666-8666-666666666666',
    '22222222-2222-4222-8222-222222222222',
    'a0',
    'action',
    'Bea action'
  );

select results_eq(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
      values (
        'g1111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        'f1111111-1111-4111-8111-111111111111',
        'b1111111-1111-4111-8111-111111111111',
        '/B1111111-1111-4111-8111-111111111111'
      )
      returning occurrence_path, owner_id$$,
  $$values (
    '/b1111111-1111-4111-8111-111111111111'::text,
    '11111111-1111-4111-8111-111111111111'::uuid
  )$$,
  'run_checks lowercases occurrence_path and copies owner from the run'
);

select throws_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g2222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
      'b5555555-5555-4555-8555-555555555555',
      '/b5555555-5555-4555-8555-555555555555'
    )$$,
  '23514',
  'check_not_action',
  'run_checks reject a heading step'
);

select throws_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g3333333-3333-4333-8333-333333333333',
      '11111111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
      'b6666666-6666-4666-8666-666666666666',
      '/b6666666-6666-4666-8666-666666666666'
    )$$,
  '23514',
  'check_not_action',
  'run_checks reject a note step'
);

select throws_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g4444444-4444-4444-8444-444444444444',
      '11111111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
      'b7777777-7777-4777-8777-777777777777',
      '/b7777777-7777-4777-8777-777777777777'
    )$$,
  '23514',
  'check_owner',
  'run_checks reject a run/step pair owned by different users'
);

select throws_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g5555555-5555-4555-8555-555555555555',
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'b1111111-1111-4111-8111-111111111111',
      '/b1111111-1111-4111-8111-111111111111'
    )$$,
  '23503',
  'run_not_found',
  'run_checks reject an unknown run_id'
);

select throws_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g6666666-6666-4666-8666-666666666666',
      '11111111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    )$$,
  '23503',
  'step_not_found',
  'run_checks reject an unknown step_id'
);

select lives_ok(
  $$insert into public.run_checks (id, owner_id, run_id, step_id, occurrence_path)
    values (
      'g7777777-7777-4777-8777-777777777777',
      '11111111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
      'b4444444-4444-4444-8444-444444444444',
      '/b4444444-4444-4444-8444-444444444444'
    )$$,
  'run_checks accept an action step owned by the run owner'
);

select * from finish();
rollback;
