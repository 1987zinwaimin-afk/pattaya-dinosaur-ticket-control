-- Owner-only: let a Staff member sign in on a replacement phone.
-- Archives the old device's profile and deactivates its session. Nothing is deleted.
create or replace function public.owner_approve_staff_device(p_staff_id text)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_staff_id text := upper(btrim(coalesce(p_staff_id,'')));
  v_count integer := 0;
begin
  if auth.uid() is null or not public.ticket_control_is_owner() then
    raise exception 'Only Owner can approve a replacement device';
  end if;
  if v_staff_id = '' then
    raise exception 'Staff ID is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('staff-self-register:'||v_staff_id));

  update public.profiles
     set is_archived = true
   where role = 'staff'
     and not coalesce(is_archived, true)
     and upper(btrim(coalesce(staff_id,''))) = v_staff_id;
  get diagnostics v_count = row_count;

  update public.staff_login_activity
     set is_active = false, updated_at = now()
   where upper(btrim(coalesce(staff_id,''))) = v_staff_id;

  return v_count;
end;
$$;
revoke all on function public.owner_approve_staff_device(text) from public, anon;
grant execute on function public.owner_approve_staff_device(text) to authenticated;
