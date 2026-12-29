-- New Normal Staff self-registration requests; no existing Staff, ticket or payroll rows are changed.
create table if not exists public.staff_approval_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  staff_id text not null,
  display_name text not null,
  birth_date date not null,
  department text not null check (department in ('all','sale','entry','playing')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text
);
create index if not exists staff_approval_requests_owner_queue_idx on public.staff_approval_requests(status, requested_at desc);
create unique index if not exists staff_approval_requests_one_pending_id_idx on public.staff_approval_requests(upper(btrim(staff_id))) where status='pending';
alter table public.staff_approval_requests enable row level security;
revoke all on public.staff_approval_requests from anon, authenticated;
grant select on public.staff_approval_requests to authenticated;
drop policy if exists "Owner can view Staff approval requests" on public.staff_approval_requests;
create policy "Owner can view Staff approval requests" on public.staff_approval_requests for select to authenticated using (public.ticket_control_is_owner());

create or replace function public.submit_staff_approval_request(p_staff_id text,p_display_name text,p_birth_date date,p_department text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 v_id text := upper(btrim(coalesce(p_staff_id,'')));
 v_name text := btrim(coalesce(p_display_name,''));
 v_existing public.staff_approval_requests%rowtype;
begin
 if auth.uid() is null then raise exception 'Please start a secure Staff session first'; end if;
 if v_id !~ '^[A-Z0-9][A-Z0-9_-]{1,31}$' then raise exception 'Staff ID must be 2–32 characters'; end if;
 if char_length(v_name)<2 or char_length(v_name)>80 then raise exception 'Please enter your full name'; end if;
 if p_birth_date is null or p_birth_date>current_date then raise exception 'A valid Date of Birth is required'; end if;
 if coalesce(p_department,'') not in ('all','sale','entry','playing') then raise exception 'Please choose a valid department'; end if;
 perform pg_advisory_xact_lock(hashtext('staff-self-register:'||v_id));
 if exists(select 1 from public.staff_directory d where upper(btrim(d.staff_id))=v_id) then raise exception 'This Staff ID is already registered. Please use the normal Staff login.'; end if;
 select * into v_existing from public.staff_approval_requests r where upper(btrim(r.staff_id))=v_id and r.status='pending' for update;
 if found then
  if v_existing.requester_id<>auth.uid() then raise exception 'This Staff ID already has a pending approval request. Please contact Owner.'; end if;
  update public.staff_approval_requests set display_name=v_name,birth_date=p_birth_date,department=p_department,requested_at=now() where id=v_existing.id;
  return jsonb_build_object('id',v_existing.id,'status','pending');
 end if;
 insert into public.staff_approval_requests(requester_id,staff_id,display_name,birth_date,department) values(auth.uid(),v_id,v_name,p_birth_date,p_department) returning id into v_existing.id;
 return jsonb_build_object('id',v_existing.id,'status','pending');
end; $$;

create or replace function public.get_my_staff_approval_status()
returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce((select jsonb_build_object('id',r.id,'staff_id',r.staff_id,'status',r.status,'requested_at',r.requested_at,'reviewed_at',r.reviewed_at,'review_note',r.review_note) from public.staff_approval_requests r where r.requester_id=auth.uid() order by r.requested_at desc limit 1),'{}'::jsonb);
$$;

create or replace function public.owner_review_staff_approval(p_request_id uuid,p_decision text,p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_request public.staff_approval_requests%rowtype;
begin
 if auth.uid() is null or not public.ticket_control_is_owner() then raise exception 'Only Owner can review Staff approval requests'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Invalid approval decision'; end if;
 select * into v_request from public.staff_approval_requests where id=p_request_id for update;
 if not found then raise exception 'Approval request not found'; end if;
 if v_request.status<>'pending' then raise exception 'This request has already been reviewed'; end if;
 if p_decision='approved' then
  if exists(select 1 from public.staff_directory d where upper(btrim(d.staff_id))=upper(btrim(v_request.staff_id))) then raise exception 'This Staff ID is already registered. Refresh the request list.'; end if;
  insert into public.staff_directory(staff_id,display_name,department,birth_date) values(upper(btrim(v_request.staff_id)),v_request.display_name,v_request.department,v_request.birth_date);
 end if;
 update public.staff_approval_requests set status=p_decision,reviewed_at=now(),reviewed_by=auth.uid(),review_note=nullif(btrim(coalesce(p_note,'')),'') where id=p_request_id;
 return jsonb_build_object('id',p_request_id,'status',p_decision);
end; $$;
revoke all on function public.submit_staff_approval_request(text,text,date,text) from public,anon;
revoke all on function public.get_my_staff_approval_status() from public,anon;
revoke all on function public.owner_review_staff_approval(uuid,text,text) from public,anon;
grant execute on function public.submit_staff_approval_request(text,text,date,text) to authenticated;
grant execute on function public.get_my_staff_approval_status() to authenticated;
grant execute on function public.owner_review_staff_approval(uuid,text,text) to authenticated;
