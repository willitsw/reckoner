-- CI Supabase images grant default table privileges to anon/authenticated.
-- Init only GRANTed intended roles and never REVOKEd extras, so anon could
-- SELECT (empty via RLS) and authenticated could INSERT profiles (RLS error).
-- Align privileges with the documented intent: anon gets nothing; no
-- insert/delete on profiles.
--
-- Also: storage.protect_delete blocks DELETE on storage.objects unless
-- storage.allow_delete_query is true (Storage API sets this). Account delete
-- must set that flag so media cleanup succeeds.

revoke all on table public.profiles from public, anon;
revoke all on table public.processes from public, anon;
revoke all on table public.steps from public, anon;
revoke all on table public.media_assets from public, anon;
revoke all on table public.runs from public, anon;
revoke all on table public.run_checks from public, anon;

revoke all on table public.profiles from authenticated;
grant select, update on table public.profiles to authenticated;

grant select, insert, update, delete on table public.processes to authenticated;
grant select, insert, update, delete on table public.steps to authenticated;
grant select, insert, update, delete on table public.media_assets to authenticated;
grant select, insert, update, delete on table public.runs to authenticated;
grant select, insert, update, delete on table public.run_checks to authenticated;

create or replace function private.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Storage API sets this; without it, storage.protect_delete rejects SQL deletes.
  perform set_config('storage.allow_delete_query', 'true', true);

  -- Auth delete does not cascade storage objects. Remove this user's files first
  -- so a later upload cannot block deleting the auth user.
  delete from storage.objects
  where owner = uid
     or owner_id = uid::text
     or (
       bucket_id = 'media'
       and (storage.foldername(name))[1] = uid::text
     );

  delete from auth.users
  where id = uid;
end;
$$;

comment on function private.delete_own_account() is
  'Deletes auth.uid() and their media objects. Cascades profiles and owned content.';

revoke all on function private.delete_own_account() from public;
grant execute on function private.delete_own_account() to authenticated;
