-- Morning birthday notification: pg_cron calls the birthday-push edge function once a day (08:00 Thailand).
create extension if not exists pg_net;

create table if not exists private.birthday_push_config (
  id boolean primary key default true check (id),
  token text not null default encode(extensions.gen_random_bytes(32),'hex'),
  last_sent_on date
);
insert into private.birthday_push_config(id) values (true) on conflict (id) do nothing;
revoke all on private.birthday_push_config from public, anon, authenticated;

-- Checks the shared token and hands out today's birthdays at most once per day.
create or replace function public.birthday_push_claim(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_people jsonb;
begin
  if not exists (select 1 from private.birthday_push_config where token = p_token) then
    raise exception 'Not allowed';
  end if;
  select jsonb_agg(jsonb_build_object('name', d.display_name,
           'user_ids', (select coalesce(jsonb_agg(p.id),'[]'::jsonb) from public.profiles p
                         where p.role = 'staff' and coalesce(p.is_archived,false) = false
                           and upper(btrim(p.staff_id)) = upper(btrim(d.staff_id))))
           order by d.display_name)
    into v_people
    from public.staff_directory d
   where d.birth_date is not null
     and (to_char(d.birth_date,'MM-DD') = to_char(v_today,'MM-DD')
          or (to_char(d.birth_date,'MM-DD') = '02-29' and to_char(v_today,'MM-DD') = '02-28'
              and extract(day from v_today + 1) = 1))
     and exists (select 1 from public.profiles p
                  where p.role = 'staff' and coalesce(p.is_archived,false) = false
                    and upper(btrim(p.staff_id)) = upper(btrim(d.staff_id)));
  if v_people is null then return '[]'::jsonb; end if;
  update private.birthday_push_config set last_sent_on = v_today
   where id and last_sent_on is distinct from v_today;
  if not found then return '[]'::jsonb; end if;
  return v_people;
end;
$$;
revoke all on function public.birthday_push_claim(text) from public, anon, authenticated;
grant execute on function public.birthday_push_claim(text) to service_role;

select cron.schedule('pattaya-dinosaur-birthday-push', '0 1 * * *', $job$
  select net.http_post(
    url := 'https://tlefnqzpilajeuyysujb.supabase.co/functions/v1/birthday-push',
    headers := jsonb_build_object('Content-Type','application/json',
                 'x-birthday-token',(select token from private.birthday_push_config where id)),
    body := '{}'::jsonb)
$job$);
