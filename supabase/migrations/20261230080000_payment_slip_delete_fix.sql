-- Deleting a slip blanks slip_data, which the old length check rejected.
do $$
declare t record; c record;
begin
  for t in select * from (values ('staff_subscription_payments',3500000),('staff_pro_subscription_payments',3400000)) v(tbl,max_len) loop
    for c in select conname from pg_constraint
      where conrelid=('public.'||t.tbl)::regclass and contype='c' and pg_get_constraintdef(oid) like '%slip_data%' loop
      execute format('alter table public.%I drop constraint %I',t.tbl,c.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check ((length(slip_data) between 20 and %s) or (slip_data = '''' and slip_deleted_at is not null))',
      t.tbl, t.tbl||'_slip_data_check', t.max_len);
  end loop;
end $$;

-- A new request can never arrive already marked as deleted.
create or replace function public.clear_slip_deleted_on_insert()
returns trigger language plpgsql set search_path = pg_temp as $$
begin
  new.slip_deleted_at := null;
  new.slip_deleted_by := null;
  return new;
end $$;
drop trigger if exists clear_slip_deleted_on_insert on public.staff_subscription_payments;
create trigger clear_slip_deleted_on_insert before insert on public.staff_subscription_payments
  for each row execute function public.clear_slip_deleted_on_insert();
drop trigger if exists clear_slip_deleted_on_insert on public.staff_pro_subscription_payments;
create trigger clear_slip_deleted_on_insert before insert on public.staff_pro_subscription_payments
  for each row execute function public.clear_slip_deleted_on_insert();
