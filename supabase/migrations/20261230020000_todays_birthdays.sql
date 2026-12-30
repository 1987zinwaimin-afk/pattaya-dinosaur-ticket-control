-- Names (never birth dates) of active Staff whose birthday is today in Thailand.
-- 29 February birthdays are shown on 28 February in non-leap years.
create or replace function public.get_todays_birthdays()
returns table(staff_id text, display_name text, is_me boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_key text := to_char(v_today,'MM-DD');
  v_feb29 boolean := v_key = '02-28' and extract(day from v_today + 1) = 1;
begin
  if not exists (
    select 1 from public.profiles me
     where me.id = auth.uid() and coalesce(me.is_archived,false) = false and me.role in ('owner','staff')
  ) then
    return;
  end if;
  return query
    select d.staff_id, d.display_name,
           exists (select 1 from public.profiles m
                    where m.id = auth.uid() and upper(btrim(m.staff_id)) = upper(btrim(d.staff_id)))
      from public.staff_directory d
     where d.birth_date is not null
       and (to_char(d.birth_date,'MM-DD') = v_key or (v_feb29 and to_char(d.birth_date,'MM-DD') = '02-29'))
       and exists (select 1 from public.profiles p
                    where p.role = 'staff' and coalesce(p.is_archived,false) = false
                      and upper(btrim(p.staff_id)) = upper(btrim(d.staff_id)))
     order by d.display_name;
end;
$$;
revoke all on function public.get_todays_birthdays() from public, anon;
grant execute on function public.get_todays_birthdays() to authenticated;
