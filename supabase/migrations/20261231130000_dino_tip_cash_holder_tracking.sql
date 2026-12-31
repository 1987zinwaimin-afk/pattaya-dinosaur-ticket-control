alter table public.dino_meet_greet_tips
  add column if not exists holder_name text not null default '';

create table if not exists public.dino_meet_greet_daily_cash_holders (
  business_date date primary key,
  holder_name text not null default '',
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.dino_meet_greet_daily_cash_holders enable row level security;

grant select, insert, update on public.dino_meet_greet_daily_cash_holders to authenticated;

drop policy if exists "Active owner and staff read Dino Meet Greet daily cash holders" on public.dino_meet_greet_daily_cash_holders;
create policy "Active owner and staff read Dino Meet Greet daily cash holders"
on public.dino_meet_greet_daily_cash_holders
for select to authenticated
using (ticket_control_is_owner() or (private.staff_site_access_is_open() and private.current_user_is_active_staff()));

drop policy if exists "Owner inserts Dino Meet Greet daily cash holders" on public.dino_meet_greet_daily_cash_holders;
create policy "Owner inserts Dino Meet Greet daily cash holders"
on public.dino_meet_greet_daily_cash_holders
for insert to authenticated
with check (ticket_control_is_owner() and updated_by = auth.uid());

drop policy if exists "Owner updates Dino Meet Greet daily cash holders" on public.dino_meet_greet_daily_cash_holders;
create policy "Owner updates Dino Meet Greet daily cash holders"
on public.dino_meet_greet_daily_cash_holders
for update to authenticated
using (ticket_control_is_owner())
with check (ticket_control_is_owner() and updated_by = auth.uid());