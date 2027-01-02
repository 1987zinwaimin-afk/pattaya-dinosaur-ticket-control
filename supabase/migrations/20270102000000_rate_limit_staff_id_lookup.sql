-- Applied to the live project as "rate_limit_staff_id_lookup".
-- Anonymous callers of lookup_staff_account_by_id are limited to 40 checks per 10 minutes per address.
create table if not exists private.staff_id_lookup_attempts (
  caller text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists staff_id_lookup_attempts_caller_idx on private.staff_id_lookup_attempts (caller, attempted_at);
alter table private.staff_id_lookup_attempts enable row level security;
revoke all on private.staff_id_lookup_attempts from public, anon, authenticated;

create or replace function public.lookup_staff_account_by_id(p_staff_id text)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_staff_id text := upper(btrim(coalesce(p_staff_id,'')));
  v_name text; v_department text; v_headers json; v_caller text;
begin
  if length(v_staff_id) < 2 or length(v_staff_id) > 32 or v_staff_id !~ '^[A-Z0-9][A-Z0-9_-]*$' then
    raise exception 'Invalid Staff ID format';
  end if;
  if auth.uid() is null then
    v_headers := nullif(current_setting('request.headers', true), '')::json;
    v_caller := md5(coalesce(v_headers->>'cf-connecting-ip', split_part(v_headers->>'x-forwarded-for', ',', 1), 'unknown'));
    delete from private.staff_id_lookup_attempts where attempted_at < now() - interval '1 day';
    if (select count(*) from private.staff_id_lookup_attempts
        where caller = v_caller and attempted_at > now() - interval '10 minutes') >= 40 then
      raise exception 'Too many Staff ID checks. Please wait 10 minutes and try again.';
    end if;
    insert into private.staff_id_lookup_attempts (caller) values (v_caller);
  end if;
  select d.display_name, coalesce(nullif(d.department,''), 'all') into v_name, v_department
  from public.staff_directory d where upper(btrim(d.staff_id)) = v_staff_id limit 1;
  if v_name is null then return null; end if;
  return jsonb_build_object('staff_id', v_staff_id, 'display_name', v_name,
    'department', case when v_department in ('all','sale','entry','playing','event') then v_department else 'all' end);
end;
$function$;
