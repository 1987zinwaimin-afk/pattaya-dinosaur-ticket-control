-- Remember who entered each quantity, so Activity History still shows it after the midnight reset.
alter table public.ticket_daily_sales add column if not exists entered_by uuid, add column if not exists entered_at timestamptz;

create or replace function private.stamp_daily_sale_entry()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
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

drop trigger if exists ticket_daily_sales_stamp_entry on public.ticket_daily_sales;
create trigger ticket_daily_sales_stamp_entry
  before insert or update on public.ticket_daily_sales
  for each row execute function private.stamp_daily_sale_entry();
