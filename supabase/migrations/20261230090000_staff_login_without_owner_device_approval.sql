-- Existing Owner-approved Staff can sign in again without a manual device approval.
-- Only IDs absent from staff_directory continue through the new-Staff approval request flow.
-- Preserve historical profiles and all linked payroll/activity records by archiving old
-- device profiles instead of deleting or rewriting their history.
create or replace function public.claim_staff_identity(
 p_staff_id text,
 p_display_name text,
 p_department text default 'all'
)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
 v_uid uuid := auth.uid();
 v_staff_id text := upper(btrim(coalesce(p_staff_id,'')));
 v_name text := btrim(coalesce(p_display_name,''));
 v_department text := lower(btrim(coalesce(p_department,'all')));
 v_existing_id text;
 v_existing_role text;
 v_archived boolean;
 v_directory_name text;
 v_directory_department text;
begin
 if v_uid is null then raise exception 'Sign in is required'; end if;
 if v_staff_id='' or v_name='' then raise exception 'Staff ID and Name are required'; end if;
 if length(v_staff_id)<2 or length(v_staff_id)>32 or v_staff_id !~ '^[A-Z0-9][A-Z0-9_-]*$' then
  raise exception 'Invalid Staff ID format';
 end if;
 if v_department not in ('all','sale','entry','playing','event') then
  raise exception 'Invalid department selection';
 end if;
 if exists(select 1 from public.event_staff_accounts e where upper(e.event_staff_id)=v_staff_id) then
  raise exception 'This ID belongs to a separate Event Staff account. Please use the Event Staff login page.';
 end if;
 perform pg_advisory_xact_lock(hashtext('staff-self-register:'||v_staff_id));
 select role,is_archived,staff_id
 into v_existing_role,v_archived,v_existing_id
 from public.profiles where id=v_uid for update;
 if found then
  if v_existing_role<>'staff' then raise exception 'This session is not a Staff account.'; end if;
  if coalesce(v_archived,true) then raise exception 'This staff account is archived. Please contact Owner.'; end if;
  if v_existing_id is not null and upper(btrim(v_existing_id))<>v_staff_id then
   raise exception 'This device is already linked to another Staff ID. Please contact Owner.';
  end if;
 end if;
 select display_name,lower(btrim(department))
 into v_directory_name,v_directory_department
 from public.staff_directory where upper(btrim(staff_id))=v_staff_id for update;
 if not found then raise exception 'This Staff ID is not approved by Owner. Please contact Owner.'; end if;
 if lower(btrim(v_directory_name))<>lower(v_name) then
  raise exception 'This Staff ID is registered with a different name. Please contact Owner.';
 end if;
 if v_directory_department not in ('all','sale','entry','playing','event') then
  raise exception 'This Staff account has an invalid Owner-assigned department. Please contact Owner.';
 end if;
 if v_department<>v_directory_department then
  raise exception 'Department does not match the Owner-approved Staff Directory. Please refresh the Staff ID lookup.';
 end if;
 if v_existing_role is null then
  -- New anonymous session for an already-approved Staff ID: retire old device
  -- profiles automatically. Archiving keeps every historical foreign-key record.
  update public.profiles
     set is_archived=true
   where role='staff'
     and not coalesce(is_archived,true)
     and upper(btrim(coalesce(staff_id,'')))=v_staff_id
     and id<>v_uid;
  insert into public.profiles(id,display_name,role,is_archived,staff_id)
  values(v_uid,v_name,'staff',false,v_staff_id);
 else
  update public.profiles set staff_id=v_staff_id,display_name=v_name where id=v_uid;
 end if;
 insert into public.staff_login_activity(
  normalized_name,display_name,staff_id,department,user_id,last_seen,logged_in_at,updated_at,is_active
 )
 values(v_staff_id,v_name,v_staff_id,v_directory_department,v_uid,now(),now(),now(),true)
 on conflict(normalized_name) do update set
  display_name=excluded.display_name,
  staff_id=excluded.staff_id,
  department=excluded.department,
  user_id=excluded.user_id,
  last_seen=excluded.last_seen,
  logged_in_at=excluded.logged_in_at,
  updated_at=excluded.updated_at,
  is_active=true;
 return v_staff_id;
end;
$function$;
