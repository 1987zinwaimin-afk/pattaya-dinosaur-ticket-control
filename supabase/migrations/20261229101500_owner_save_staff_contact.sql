-- Owner-only: set the contact details Staff see (read by get_system_administrator_contact).
create or replace function public.owner_save_staff_contact(p_phone text, p_platform text, p_link text)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if auth.uid() is null or not public.ticket_control_is_owner() then
    raise exception 'Only Owner can update Staff contact details';
  end if;
  if length(coalesce(p_phone,'')) > 30 or length(coalesce(p_platform,'')) > 30 or length(coalesce(p_link,'')) > 200 then
    raise exception 'Contact details are too long';
  end if;
  update public.profiles
     set phone = nullif(btrim(coalesce(p_phone,'')), ''),
         social_platform = nullif(btrim(coalesce(p_platform,'')), ''),
         social_link = nullif(btrim(coalesce(p_link,'')), '')
   where id = auth.uid() and role = 'owner';
  return found;
end;
$$;
revoke all on function public.owner_save_staff_contact(text,text,text) from public, anon;
grant execute on function public.owner_save_staff_contact(text,text,text) to authenticated;
