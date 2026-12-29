-- Owner-only: permanently delete one past month of history records. Sales figures are kept.
alter table public.ticket_manual_sales alter column created_by drop not null;

-- Let history names be cleared (the stamp must not put them back).
create or replace function private.stamp_daily_sale_entry()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  if tg_op = 'UPDATE' and new.entered_by is null and old.entered_by is not null then
    return new;
  end if;
  if new.business_date >= (clock_timestamp() at time zone 'Asia/Bangkok')::date - 1
     and coalesce(new.quantity,0) > 0
     and (tg_op = 'INSERT' or old.entered_by is null or new.quantity is distinct from old.quantity) then
    select t.updated_by, t.updated_at into new.entered_by, new.entered_at
      from public.tickets t
     where t.id::text = new.ticket_id::text and t.quantity = new.quantity;
    if new.entered_by is null and tg_op = 'UPDATE' then
      new.entered_by := old.entered_by;
      new.entered_at := old.entered_at;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.owner_purge_history_month(p_month date)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_reports integer; v_roster integer; v_names integer; v_missed integer;
begin
  if auth.uid() is null or not public.ticket_control_is_owner() then
    raise exception 'Only Owner can delete history';
  end if;
  if p_month is null or v_to > date_trunc('month', clock_timestamp() at time zone 'Asia/Bangkok')::date then
    raise exception 'Only past months can be deleted';
  end if;
  delete from public.report_activity
   where created_at >= (v_from::timestamp at time zone 'Asia/Bangkok')
     and created_at < (v_to::timestamp at time zone 'Asia/Bangkok');
  get diagnostics v_reports = row_count;
  delete from public.daily_duty_roster_activity where roster_date >= v_from and roster_date < v_to;
  get diagnostics v_roster = row_count;
  update public.ticket_daily_sales set entered_by = null, entered_at = null
   where business_date >= v_from and business_date < v_to and entered_by is not null;
  get diagnostics v_names = row_count;
  update public.ticket_manual_sales set created_by = null
   where business_date >= v_from and business_date < v_to and created_by is not null;
  get diagnostics v_missed = row_count;
  return jsonb_build_object('reports', v_reports, 'roster', v_roster, 'names', v_names + v_missed);
end;
$$;
revoke all on function public.owner_purge_history_month(date) from public, anon;
grant execute on function public.owner_purge_history_month(date) to authenticated;
