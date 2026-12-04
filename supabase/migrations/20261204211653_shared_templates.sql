-- Public template snapshots (GROWTH-007 / reckoner-8dw.15).
-- Publish copies allowed fields into this table; anon never reads live
-- processes / steps / runs / media_assets. Aligns with SharedTemplatePort DTO:
-- PublicSharedTemplate + PublicTemplateProcess[] in payload.

create table public.shared_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  category text not null
    constraint shared_templates_category_check
    check (
      category in (
        'photography',
        'cycling',
        '3d_printing',
        'camping',
        'makers',
        'other',
        'unknown'
      )
    ),
  slug text not null
    constraint shared_templates_slug_check
    check (char_length(trim(slug)) > 0),
  title text not null default '',
  notes text not null default '',
  attribution_name text not null default '',
  status text not null default 'draft'
    constraint shared_templates_status_check
    check (status in ('draft', 'published', 'unpublished')),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  -- Private authoring link for republish authz only — never granted to anon.
  source_process_id uuid,
  has_nested_include boolean not null default false,
  root_key text not null default 'root',
  -- Self-contained PublicTemplateProcess[] snapshot (nested includes inlined).
  payload jsonb not null default '[]'::jsonb,
  constraint shared_templates_category_slug_key unique (category, slug)
);

comment on table public.shared_templates is
  'Public publish snapshots for /t/{category}/{slug}. Not live library rows.';
comment on column public.shared_templates.source_process_id is
  'Opaque owner-only link to the source process for republish. No anon grant.';
comment on column public.shared_templates.payload is
  'JSON array of PublicTemplateProcess: key, title, notes, steps[{body,kind,optional,notes,url,position,childKey}].';
comment on column public.shared_templates.attribution_name is
  'Display name snapshotted at publish time (not a live profile join).';

create index shared_templates_owner_id_idx
  on public.shared_templates (owner_id);

-- Public browse/list: category + published_at for published rows only.
create index shared_templates_published_category_published_at_idx
  on public.shared_templates (category, published_at desc)
  where status = 'published';

alter table public.shared_templates enable row level security;
alter table public.shared_templates force row level security;

-- Anon: published snapshots only.
create policy shared_templates_anon_select
  on public.shared_templates
  for select
  to anon
  using (status = 'published');

-- Authenticated: published (browse/import) or own drafts/unpublished (manage).
create policy shared_templates_authenticated_select
  on public.shared_templates
  for select
  to authenticated
  using (
    status = 'published'
    or owner_id = (select auth.uid())
  );

create policy shared_templates_authenticated_insert
  on public.shared_templates
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy shared_templates_authenticated_update
  on public.shared_templates
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy shared_templates_authenticated_delete
  on public.shared_templates
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- Least privilege: revoke defaults, then grant only intended columns/roles.
-- Anon must not see source_process_id (or owner_id — attribution is a string).
revoke all on table public.shared_templates from public, anon, authenticated;

grant select (
  id,
  category,
  slug,
  title,
  notes,
  attribution_name,
  status,
  published_at,
  updated_at,
  created_at,
  has_nested_include,
  root_key,
  payload
) on table public.shared_templates to anon;

grant select, insert, update, delete on table public.shared_templates to authenticated;
grant select, insert, update, delete on table public.shared_templates to service_role;
