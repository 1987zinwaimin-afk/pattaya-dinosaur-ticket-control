-- Today's birthdays for Owner and Staff; tomorrow's for the Owner only. Names, never birth dates.
create or replace function public.get_birthday_overview()
returns table(day text, staff_id text, display_name text, is_me boolean, chat_user_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_role text;
begin
  select me.role into v_role from public.profiles me
   where me.id = auth.uid() and coalesce(me.is_archived,false) = false and me.role in ('owner','staff');
  if v_role is null then return; end if;
  return query
    select x.day, d.staff_id::text, d.display_name::text,
           exists (select 1 from public.profiles m
                    where m.id = auth.uid() and upper(btrim(m.staff_id)) = upper(btrim(d.staff_id))),
           p.id
      from (values ('today', v_today), ('tomorrow', v_today + 1)) as x(day, on_date)
      join public.staff_directory d
        on d.birth_date is not null
       and (to_char(d.birth_date,'MM-DD') = to_char(x.on_date,'MM-DD')
            or (to_char(d.birth_date,'MM-DD') = '02-29' and to_char(x.on_date,'MM-DD') = '02-28'
                and extract(day from x.on_date + 1) = 1))
      join lateral (select pr.id from public.profiles pr
                     where pr.role = 'staff' and coalesce(pr.is_archived,false) = false
                       and upper(btrim(pr.staff_id)) = upper(btrim(d.staff_id))
                     order by pr.created_at desc limit 1) p on true
     where x.day = 'today' or v_role = 'owner'
     order by x.day, d.display_name;
end;
$$;
revoke all on function public.get_birthday_overview() from public, anon;
grant execute on function public.get_birthday_overview() to authenticated;
