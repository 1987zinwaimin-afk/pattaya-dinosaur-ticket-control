create table if not exists public.staff_department_access (
  staff_id text primary key,
  event_tickets_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null,
  constraint staff_department_access_staff_id_format
    check (staff_id = upper(btrim(staff_id)) and length(staff_id) between 2 and 32)
);

alter table public.staff_department_access enable row level security;

grant select, insert, update on public.staff_department_access to authenticated;

drop policy if exists "Owner and matching staff can read department access" on public.staff_department_access;
create policy "Owner and matching staff can read department access"
on public.staff_department_access
for select
to authenticated
using (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'staff'
      and upper(btrim(coalesce(p.staff_id, ''))) = staff_department_access.staff_id
  )
);

drop policy if exists "Owner can insert department access" on public.staff_department_access;
create policy "Owner can insert department access"
on public.staff_department_access
for insert
to authenticated
with check (public.ticket_control_is_owner());

drop policy if exists "Owner can update department access" on public.staff_department_access;
create policy "Owner can update department access"
on public.staff_department_access
for update
to authenticated
using (public.ticket_control_is_owner())
with check (public.ticket_control_is_owner());
