alter table public.profiles
  add column if not exists personal_name text;

create or replace function public.save_my_profile(
  p_personal_name text,
  p_birth_date date,
  p_avatar_url text
) returns public.profiles
language plpgsql
security definer
set search_path = public, storage, pg_temp
as $$
declare
  v_profile public.profiles;
  v_uid uuid := auth.uid();
  v_prefix text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
    and role in ('owner','staff')
    and coalesce(is_archived,false) = false
  for update;

  if not found then
    raise exception 'Active account profile not found';
  end if;

  if p_personal_name is null or length(btrim(p_personal_name)) < 1 or length(btrim(p_personal_name)) > 80 then
    raise exception 'Name must be between 1 and 80 characters';
  end if;

  if p_birth_date is not null and p_birth_date > current_date then
    raise exception 'Date of birth cannot be in the future';
  end if;

  if p_avatar_url is not null then
    v_prefix := 'https://tlefnqzpilajeuyysujb.supabase.co/storage/v1/object/public/profile-photos/' || v_uid::text || '/';
    if left(p_avatar_url, length(v_prefix)) <> v_prefix then
      raise exception 'Profile photo must belong to the signed-in account';
    end if;
  end if;

  update public.profiles
     set personal_name = btrim(p_personal_name),
         birth_date = p_birth_date,
         avatar_url = p_avatar_url
   where id = v_uid
   returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.save_my_profile(text,date,text) from public;
grant execute on function public.save_my_profile(text,date,text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users upload own profile photos" on storage.objects;
create policy "Users upload own profile photos"
on storage.objects for insert to authenticated
with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users update own profile photos" on storage.objects;
create policy "Users update own profile photos"
on storage.objects for update to authenticated
using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own profile photos" on storage.objects;
create policy "Users delete own profile photos"
on storage.objects for delete to authenticated
using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
