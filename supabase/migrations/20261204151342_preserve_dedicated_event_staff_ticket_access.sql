drop policy if exists "Staff event ticket permission gate" on public.tickets;
create policy "Staff event ticket permission gate"
on public.tickets
as restrictive
for all
to authenticated
using (
  department is distinct from 'event'
  or public.ticket_control_is_owner()
  or exists (
    select 1
    from public.staff_department_access a
    join public.profiles p
      on upper(btrim(coalesce(p.staff_id, ''))) = a.staff_id
    where p.id = (select auth.uid())
      and p.role = 'staff'
      and a.event_tickets_enabled = true
  )
  or exists (
    select 1
    from public.event_staff_accounts e
    where e.auth_user_id = (select auth.uid())
      and e.is_active = true
  )
)
with check (
  department is distinct from 'event'
  or public.ticket_control_is_owner()
  or exists (
    select 1
    from public.staff_department_access a
    join public.profiles p
      on upper(btrim(coalesce(p.staff_id, ''))) = a.staff_id
    where p.id = (select auth.uid())
      and p.role = 'staff'
      and a.event_tickets_enabled = true
  )
  or exists (
    select 1
    from public.event_staff_accounts e
    where e.auth_user_id = (select auth.uid())
      and e.is_active = true
  )
);
