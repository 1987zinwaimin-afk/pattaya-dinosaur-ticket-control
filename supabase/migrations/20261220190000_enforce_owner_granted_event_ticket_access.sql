-- Enforce Owner-granted Event Tickets access even when legacy permissive policies exist.
-- This migration does not change any Staff access rows; Owner controls those separately.

drop policy if exists "tickets_event_access_restriction" on public.tickets;
create policy "tickets_event_access_restriction"
on public.tickets
as restrictive
for all
to authenticated
using (
  department is distinct from 'event'
  or public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
  )
  or exists (
    select 1
    from public.event_staff_accounts e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
  )
)
with check (
  department is distinct from 'event'
  or public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
  )
  or exists (
    select 1
    from public.event_staff_accounts e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
  )
);

drop policy if exists "event_location_sessions_access_restriction" on public.event_location_sessions;
drop policy if exists "event_location_sessions_select_access_restriction" on public.event_location_sessions;
create policy "event_location_sessions_select_access_restriction"
on public.event_location_sessions
as restrictive
for select
to authenticated
using (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
  )
);

drop policy if exists "event_location_sessions_insert_access_restriction" on public.event_location_sessions;
create policy "event_location_sessions_insert_access_restriction"
on public.event_location_sessions
as restrictive
for insert
to authenticated
with check (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
      and event_location_sessions.created_by = auth.uid()
      and event_location_sessions.staff_id = p.staff_id
  )
);

drop policy if exists "event_location_sessions_update_access_restriction" on public.event_location_sessions;
create policy "event_location_sessions_update_access_restriction"
on public.event_location_sessions
as restrictive
for update
to authenticated
using (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
      and event_location_sessions.created_by = auth.uid()
      and event_location_sessions.staff_id = p.staff_id
      and event_location_sessions.is_archived = false
  )
)
with check (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
      and event_location_sessions.created_by = auth.uid()
      and event_location_sessions.staff_id = p.staff_id
  )
);

drop policy if exists "event_location_sessions_delete_owner_only" on public.event_location_sessions;
create policy "event_location_sessions_delete_owner_only"
on public.event_location_sessions
as restrictive
for delete
to authenticated
using (public.ticket_control_is_owner());

drop policy if exists "event_locations_access_restriction" on public.event_locations;
create policy "event_locations_access_restriction"
on public.event_locations
as restrictive
for all
to authenticated
using (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
  )
)
with check (
  public.ticket_control_is_owner()
  or exists (
    select 1
    from public.profiles p
    join public.staff_department_access a
      on a.staff_id = upper(btrim(coalesce(p.staff_id, '')))
    where p.id = auth.uid()
      and p.role = 'staff'
      and coalesce(p.is_archived, false) = false
      and a.event_tickets_enabled = true
  )
);

-- Existing legacy DELETE policy on event_locations allows all ticket staff;
-- this restrictive policy makes deletion Owner-only.
drop policy if exists "event_locations_delete_owner_only" on public.event_locations;
create policy "event_locations_delete_owner_only"
on public.event_locations
as restrictive
for delete
to authenticated
using (public.ticket_control_is_owner());
