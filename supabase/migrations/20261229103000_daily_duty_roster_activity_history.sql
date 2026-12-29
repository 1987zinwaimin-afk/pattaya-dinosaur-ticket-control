create table if not exists public.daily_duty_roster_activity (
  id bigint generated always as identity primary key,
  roster_date date not null,
  action text not null default 'saved',
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  roster_data jsonb
);

create index if not exists daily_duty_roster_activity_date_idx
  on public.daily_duty_roster_activity (roster_date desc, changed_at desc);

alter table public.daily_duty_roster_activity enable row level security;
revoke all on public.daily_duty_roster_activity from anon, authenticated;
grant select on public.daily_duty_roster_activity to authenticated;

drop policy if exists "Owners and active staff can view roster activity"
  on public.daily_duty_roster_activity;
create policy "Owners and active staff can view roster activity"
  on public.daily_duty_roster_activity for select to authenticated
  using (public.ticket_control_is_owner() or private.current_user_is_active_staff());

create or replace function public.log_daily_duty_roster_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.daily_duty_roster_activity
    (roster_date, action, changed_by, changed_at, roster_data)
  values
    (new.roster_date,
     case when tg_op = 'INSERT' then 'created' else 'updated' end,
     coalesce(new.updated_by, auth.uid()),
     coalesce(new.updated_at, now()),
     new.roster_data);
  return new;
end;
$$;

revoke execute on function public.log_daily_duty_roster_activity()
  from public, anon, authenticated;

drop trigger if exists daily_duty_roster_activity_log
  on public.daily_duty_roster_days;
create trigger daily_duty_roster_activity_log
  after insert or update on public.daily_duty_roster_days
  for each row execute function public.log_daily_duty_roster_activity();

insert into public.daily_duty_roster_activity
  (roster_date, action, changed_by, changed_at, roster_data)
select roster_date, 'existing_latest', updated_by, updated_at, roster_data
from public.daily_duty_roster_days d
where d.updated_at is not null
  and not exists (
    select 1 from public.daily_duty_roster_activity a
    where a.roster_date = d.roster_date
  );
