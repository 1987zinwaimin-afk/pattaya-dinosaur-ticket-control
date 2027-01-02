-- One row for every change to a Playing/Entry ticket counter: who, how many, when.
create table if not exists public.ticket_quantity_log (
  id bigint generated always as identity primary key,
  business_date date not null,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  department text not null,
  user_id uuid,
  staff_name text not null,
  delta integer not null,
  created_at timestamptz not null default now()
);
create index if not exists ticket_quantity_log_date_ticket on public.ticket_quantity_log (business_date, ticket_id);
create index if not exists ticket_quantity_log_ticket on public.ticket_quantity_log (ticket_id);

alter table public.ticket_quantity_log enable row level security;
revoke all on public.ticket_quantity_log from anon, authenticated;
grant select on public.ticket_quantity_log to authenticated;
create policy ticket_quantity_log_read on public.ticket_quantity_log for select to authenticated
  using (private.current_user_can_access_ticket_department(department));

create or replace function private.log_ticket_quantity_change()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_old integer := 0;
  v_name text;
begin
  if tg_op = 'UPDATE' then v_old := coalesce(old.quantity, 0); end if;
  if new.department not in ('playing', 'entry')
     or coalesce(new.quantity, 0) = v_old
     or auth.uid() is null
     or current_setting('pdk.daily_rollover', true) = '1' then
    return new;
  end if;
  select a.display_name into v_name from public.staff_login_activity a
   where a.user_id = auth.uid() order by a.updated_at desc nulls last limit 1;
  if v_name is null then
    select coalesce(nullif(p.display_name, ''), nullif(p.personal_name, ''), p.staff_id)
      into v_name from public.profiles p where p.id = auth.uid();
  end if;
  insert into public.ticket_quantity_log (business_date, ticket_id, department, user_id, staff_name, delta)
  values ((clock_timestamp() at time zone 'Asia/Bangkok')::date, new.id, new.department,
          auth.uid(), coalesce(v_name, 'Unknown'), coalesce(new.quantity, 0) - v_old);
  return new;
exception when others then
  -- A logging problem must never stop a ticket from being counted.
  return new;
end;
$$;

drop trigger if exists tickets_log_quantity_change on public.tickets;
create trigger tickets_log_quantity_change
  after insert or update of quantity on public.tickets
  for each row execute function private.log_ticket_quantity_change();

-- Deleting a saved day (monthly cleanup / history purge) removes its entry log too.
create or replace function private.drop_quantity_log_with_daily_sale()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  delete from public.ticket_quantity_log l
   where l.business_date = old.business_date and l.ticket_id = old.ticket_id;
  return old;
end;
$$;

drop trigger if exists ticket_daily_sales_drop_quantity_log on public.ticket_daily_sales;
create trigger ticket_daily_sales_drop_quantity_log
  after delete on public.ticket_daily_sales
  for each row execute function private.drop_quantity_log_with_daily_sale();

-- The midnight reset to zero is not a staff action.
do $mig$
declare v_def text := pg_get_functiondef('private.archive_and_clear_daily_ticket_sales()'::regprocedure);
begin
  if position('pdk.daily_rollover' in v_def) = 0 then
    v_def := replace(v_def, 'UPDATE public.tickets', 'PERFORM set_config(''pdk.daily_rollover'', ''1'', true);
  UPDATE public.tickets');
    v_def := replace(v_def, 'INSERT INTO private.ticket_daily_rollovers', 'PERFORM set_config(''pdk.daily_rollover'', '''', true);
  INSERT INTO private.ticket_daily_rollovers');
    execute v_def;
  end if;
end;
$mig$;

alter publication supabase_realtime add table public.ticket_quantity_log;
