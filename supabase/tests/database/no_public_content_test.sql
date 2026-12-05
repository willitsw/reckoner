-- Private-collection model: no public shared templates, anon sees no content.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

select hasnt_table('public', 'shared_templates', 'shared_templates table is removed');

insert into auth.users (id, email)
values ('11111111-1111-4111-8111-111111111111', 'ada@example.com');

insert into public.processes (id, owner_id, title)
values ('a3333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Ada process');

select ok(
  not has_table_privilege('anon', 'public.processes', 'select'),
  'anon has no select privilege on processes'
);

set local role anon;

select throws_ok(
  $$select id from public.processes$$,
  '42501',
  'permission denied for table processes',
  'anon cannot read processes'
);

reset role;

select * from finish();
rollback;
