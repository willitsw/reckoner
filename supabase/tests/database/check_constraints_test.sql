-- Check constraints and the one-in-progress partial unique index.
-- Run against local Supabase: supabase test db
begin;

create extension if not exists pgtap with schema extensions;

select plan(26);

-- Fixed users so assertions stay readable. Signup trigger creates profiles.
insert into auth.users (id, email)
values ('11111111-1111-4111-8111-111111111111', 'ada@example.com');

insert into public.processes (id, owner_id, title)
values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Sourdough'),
  ('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', 'Starter feed');

-- ---------------------------------------------------------------------------
-- processes_pin_or_archive
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.processes (id, owner_id, title, pinned_at, archived_at)
    values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      '11111111-1111-4111-8111-111111111111',
      'both',
      now(),
      now()
    )$$,
  '23514',
  'new row for relation "processes" violates check constraint "processes_pin_or_archive"',
  'processes_pin_or_archive rejects pinned and archived together'
);

select lives_ok(
  $$insert into public.processes (id, owner_id, title, pinned_at)
    values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      '11111111-1111-4111-8111-111111111111',
      'pinned only',
      now()
    )$$,
  'processes_pin_or_archive allows pinned without archived'
);

select lives_ok(
  $$insert into public.processes (id, owner_id, title, archived_at)
    values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      '11111111-1111-4111-8111-111111111111',
      'archived only',
      now()
    )$$,
  'processes_pin_or_archive allows archived without pinned'
);

-- ---------------------------------------------------------------------------
-- steps_not_self_include
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.steps (id, process_id, position, kind, child_process_id)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      '33333333-3333-4333-8333-333333333333',
      'a0',
      'action',
      '33333333-3333-4333-8333-333333333333'
    )$$,
  '23514',
  'new row for relation "steps" violates check constraint "steps_not_self_include"',
  'steps_not_self_include rejects including the same process'
);

select lives_ok(
  $$insert into public.steps (id, process_id, position, kind, child_process_id)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
      '33333333-3333-4333-8333-333333333333',
      'a1',
      'action',
      '44444444-4444-4444-8444-444444444444'
    )$$,
  'steps_not_self_include allows including a different process'
);

-- ---------------------------------------------------------------------------
-- steps_optional_is_action
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.steps (id, process_id, position, kind, optional)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      '33333333-3333-4333-8333-333333333333',
      'a2',
      'heading',
      true
    )$$,
  '23514',
  'new row for relation "steps" violates check constraint "steps_optional_is_action"',
  'steps_optional_is_action rejects optional non-action steps'
);

select lives_ok(
  $$insert into public.steps (id, process_id, position, kind, optional)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4',
      '33333333-3333-4333-8333-333333333333',
      'a3',
      'action',
      true
    )$$,
  'steps_optional_is_action allows optional actions'
);

-- ---------------------------------------------------------------------------
-- steps_include_is_action
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.steps (id, process_id, position, kind, child_process_id)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5',
      '33333333-3333-4333-8333-333333333333',
      'a4',
      'heading',
      '44444444-4444-4444-8444-444444444444'
    )$$,
  '23514',
  'new row for relation "steps" violates check constraint "steps_include_is_action"',
  'steps_include_is_action rejects includes that are not actions'
);

select lives_ok(
  $$insert into public.steps (id, process_id, position, kind, child_process_id)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6',
      '33333333-3333-4333-8333-333333333333',
      'a5',
      'action',
      '44444444-4444-4444-8444-444444444444'
    )$$,
  'steps_include_is_action allows action includes'
);

-- ---------------------------------------------------------------------------
-- steps_url_http
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.steps (id, process_id, position, kind, url)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7',
      '33333333-3333-4333-8333-333333333333',
      'a6',
      'action',
      'ftp://example.com/file'
    )$$,
  '23514',
  'new row for relation "steps" violates check constraint "steps_url_http"',
  'steps_url_http rejects non-http(s) urls'
);

select lives_ok(
  $$insert into public.steps (id, process_id, position, kind, url)
    values (
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8',
      '33333333-3333-4333-8333-333333333333',
      'a7',
      'action',
      'https://example.com/recipe'
    )$$,
  'steps_url_http allows https urls'
);

-- Action step used by media and run_checks fixtures below.
insert into public.steps (id, process_id, position, kind, body)
values (
  '55555555-5555-4555-8555-555555555555',
  '33333333-3333-4333-8333-333333333333',
  'b0',
  'action',
  'Mix'
);

-- ---------------------------------------------------------------------------
-- media_assets_cover_is_image
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.media_assets (
      id, process_id, kind, storage_path, position, is_cover
    ) values (
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      '33333333-3333-4333-8333-333333333333',
      'audio',
      '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      'c0',
      true
    )$$,
  '23514',
  'new row for relation "media_assets" violates check constraint "media_assets_cover_is_image"',
  'media_assets_cover_is_image rejects cover audio'
);

select lives_ok(
  $$insert into public.media_assets (
      id, process_id, kind, storage_path, position, is_cover
    ) values (
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
      '33333333-3333-4333-8333-333333333333',
      'image',
      '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
      'c1',
      true
    )$$,
  'media_assets_cover_is_image allows cover images'
);

-- ---------------------------------------------------------------------------
-- media_assets_byte_size_check
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.media_assets (
      id, process_id, kind, storage_path, position, byte_size
    ) values (
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
      '33333333-3333-4333-8333-333333333333',
      'image',
      '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
      'c2',
      -1
    )$$,
  '23514',
  'new row for relation "media_assets" violates check constraint "media_assets_byte_size_check"',
  'media_assets_byte_size_check rejects negative byte_size'
);

select lives_ok(
  $$insert into public.media_assets (
      id, process_id, kind, storage_path, position, byte_size
    ) values (
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc4',
      '33333333-3333-4333-8333-333333333333',
      'image',
      '11111111-1111-4111-8111-111111111111/cccccccc-cccc-4ccc-8ccc-ccccccccccc4',
      'c3',
      0
    )$$,
  'media_assets_byte_size_check allows zero byte_size'
);

-- ---------------------------------------------------------------------------
-- runs_completed_at_matches_status
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.runs (id, process_id, status, completed_at)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      '33333333-3333-4333-8333-333333333333',
      'completed',
      null
    )$$,
  '23514',
  'new row for relation "runs" violates check constraint "runs_completed_at_matches_status"',
  'runs_completed_at_matches_status rejects completed without completed_at'
);

select throws_ok(
  $$insert into public.runs (id, process_id, status, completed_at)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd0',
      '33333333-3333-4333-8333-333333333333',
      'in_progress',
      now()
    )$$,
  '23514',
  'new row for relation "runs" violates check constraint "runs_completed_at_matches_status"',
  'runs_completed_at_matches_status rejects in_progress with completed_at'
);

select lives_ok(
  $$insert into public.runs (id, process_id, status, completed_at)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
      '33333333-3333-4333-8333-333333333333',
      'completed',
      now()
    )$$,
  'runs_completed_at_matches_status allows completed with completed_at'
);

select lives_ok(
  $$insert into public.runs (id, process_id, status)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
      '44444444-4444-4444-8444-444444444444',
      'discarded'
    )$$,
  'runs_completed_at_matches_status allows discarded without completed_at'
);

-- ---------------------------------------------------------------------------
-- run_checks_path_matches_step + run_checks_run_path_unique
-- ---------------------------------------------------------------------------

insert into public.runs (id, process_id, status)
values (
  '66666666-6666-4666-8666-666666666666',
  '33333333-3333-4333-8333-333333333333',
  'in_progress'
);

select throws_ok(
  $$insert into public.run_checks (id, run_id, step_id, occurrence_path)
    values (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      '66666666-6666-4666-8666-666666666666',
      '55555555-5555-4555-8555-555555555555',
      '/11111111-1111-4111-8111-111111111111'
    )$$,
  '23514',
  'new row for relation "run_checks" violates check constraint "run_checks_path_matches_step"',
  'run_checks_path_matches_step rejects a path that does not end with step_id'
);

select lives_ok(
  $$insert into public.run_checks (id, run_id, step_id, occurrence_path)
    values (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
      '66666666-6666-4666-8666-666666666666',
      '55555555-5555-4555-8555-555555555555',
      '/55555555-5555-4555-8555-555555555555'
    )$$,
  'run_checks_path_matches_step allows a path ending with step_id'
);

select throws_ok(
  $$insert into public.run_checks (id, run_id, step_id, occurrence_path)
    values (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
      '66666666-6666-4666-8666-666666666666',
      '55555555-5555-4555-8555-555555555555',
      '/55555555-5555-4555-8555-555555555555'
    )$$,
  '23505',
  'duplicate key value violates unique constraint "run_checks_run_path_unique"',
  'run_checks_run_path_unique rejects the same run_id and occurrence_path twice'
);

select lives_ok(
  $$insert into public.run_checks (id, run_id, step_id, occurrence_path)
    values (
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',
      '66666666-6666-4666-8666-666666666666',
      '55555555-5555-4555-8555-555555555555',
      '/44444444-4444-4444-8444-444444444444/55555555-5555-4555-8555-555555555555'
    )$$,
  'run_checks_run_path_unique allows a different occurrence_path on the same run'
);

-- ---------------------------------------------------------------------------
-- runs_one_in_progress_idx
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into public.runs (id, process_id, status)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd3',
      '33333333-3333-4333-8333-333333333333',
      'in_progress'
    )$$,
  '23505',
  'duplicate key value violates unique constraint "runs_one_in_progress_idx"',
  'runs_one_in_progress_idx rejects a second in_progress run for the same owner and process'
);

-- Clear the blocking in_progress run via discard, then start again.
update public.runs
set status = 'discarded'
where id = '66666666-6666-4666-8666-666666666666';

select lives_ok(
  $$insert into public.runs (id, process_id, status)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd4',
      '33333333-3333-4333-8333-333333333333',
      'in_progress'
    )$$,
  'runs_one_in_progress_idx allows a new in_progress after discarded'
);

update public.runs
set status = 'completed', completed_at = now()
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';

select lives_ok(
  $$insert into public.runs (id, process_id, status)
    values (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd5',
      '33333333-3333-4333-8333-333333333333',
      'in_progress'
    )$$,
  'runs_one_in_progress_idx allows a new in_progress after completed'
);

select * from finish();
rollback;
