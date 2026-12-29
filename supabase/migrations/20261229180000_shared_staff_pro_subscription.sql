-- Shared Staff Pro subscription: one approved payment activates Pro for every Staff account.
create table if not exists public.staff_pro_subscription (
  subscription_key text primary key default 'shared_staff_pro' check (subscription_key = 'shared_staff_pro'),
  monthly_price numeric(14,2) not null default 0 check (monthly_price >= 0),
  yearly_price numeric(14,2) not null default 0 check (yearly_price >= 0),
  currency_code text not null default 'THB' check (currency_code in ('THB','MMK')),
  starts_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.staff_pro_subscription(subscription_key)
values ('shared_staff_pro')
on conflict (subscription_key) do nothing;

create table if not exists public.staff_pro_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null check (length(trim(staff_id)) between 1 and 32),
  staff_name text not null check (length(trim(staff_name)) between 1 and 80),
  plan_type text not null check (plan_type in ('monthly','yearly')),
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null check (currency_code in ('THB','MMK')),
  slip_data text not null check (length(slip_data) between 20 and 3400000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_note text
);
create index if not exists staff_pro_subscription_payments_status_submitted_idx
  on public.staff_pro_subscription_payments(status, submitted_at desc);

alter table public.staff_pro_subscription enable row level security;
alter table public.staff_pro_subscription_payments enable row level security;

drop policy if exists "staff pro subscription public read" on public.staff_pro_subscription;
create policy "staff pro subscription public read"
  on public.staff_pro_subscription for select to anon, authenticated using (true);
drop policy if exists "staff pro subscription owner update" on public.staff_pro_subscription;
create policy "staff pro subscription owner update"
  on public.staff_pro_subscription for update to authenticated
  using (public.ticket_control_is_owner())
  with check (public.ticket_control_is_owner());

drop policy if exists "staff pro payments owner read" on public.staff_pro_subscription_payments;
create policy "staff pro payments owner read"
  on public.staff_pro_subscription_payments for select to authenticated
  using (public.ticket_control_is_owner());
drop policy if exists "staff pro payments public submit" on public.staff_pro_subscription_payments;
create policy "staff pro payments public submit"
  on public.staff_pro_subscription_payments for insert to anon, authenticated
  with check (
    status = 'pending' and reviewed_at is null and reviewed_by is null
    and exists (
      select 1 from public.staff_pro_subscription s
      where s.subscription_key = 'shared_staff_pro'
        and s.currency_code = staff_pro_subscription_payments.currency_code
        and amount = case plan_type
          when 'monthly' then s.monthly_price
          when 'yearly' then s.yearly_price
          else 0
        end
        and amount > 0
    )
  );

grant select on public.staff_pro_subscription to anon, authenticated;
grant update on public.staff_pro_subscription to authenticated;
grant select, insert on public.staff_pro_subscription_payments to anon, authenticated;

create or replace function public.staff_pro_subscription_save_prices(
  p_monthly_price numeric,
  p_yearly_price numeric,
  p_currency_code text
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_currency text := upper(trim(coalesce(p_currency_code,'')));
  v_max numeric;
begin
  if auth.uid() is null or not public.ticket_control_is_owner() then
    raise exception 'Only the Owner can change Pro prices';
  end if;
  if v_currency not in ('THB','MMK') then raise exception 'Currency must be THB or MMK'; end if;
  v_max := case when v_currency='THB' then 1000000 else 1000000000 end;
  if p_monthly_price is null or p_yearly_price is null
     or p_monthly_price < 0 or p_yearly_price < 0
     or p_monthly_price > v_max or p_yearly_price > v_max
     or (p_monthly_price = 0 and p_yearly_price = 0) then
    raise exception 'Set at least one valid Pro price';
  end if;
  update public.staff_pro_subscription
     set monthly_price=p_monthly_price, yearly_price=p_yearly_price,
         currency_code=v_currency, updated_at=now(), updated_by=auth.uid()
   where subscription_key='shared_staff_pro';
  return jsonb_build_object('success',true,'monthly_price',p_monthly_price,
    'yearly_price',p_yearly_price,'currency_code',v_currency);
end;
$$;
revoke all on function public.staff_pro_subscription_save_prices(numeric,numeric,text) from public, anon;
grant execute on function public.staff_pro_subscription_save_prices(numeric,numeric,text) to authenticated;

create or replace function public.staff_pro_subscription_review_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_payment public.staff_pro_subscription_payments%rowtype;
  v_start timestamptz;
  v_expiry timestamptz;
begin
  if auth.uid() is null or not public.ticket_control_is_owner() then
    raise exception 'Only the Owner can review Pro payments';
  end if;
  select * into v_payment
    from public.staff_pro_subscription_payments
   where id=p_payment_id for update;
  if not found then raise exception 'Pro payment request not found'; end if;
  if v_payment.status <> 'pending' then raise exception 'This Pro payment has already been reviewed'; end if;

  if p_approve then
    select starts_at, expires_at into v_start, v_expiry
      from public.staff_pro_subscription
     where subscription_key='shared_staff_pro' for update;
    if not found then raise exception 'Shared Pro subscription settings are missing'; end if;
    v_start := greatest(now(), coalesce(v_expiry, now()));
    v_expiry := case when v_payment.plan_type='yearly'
      then v_start + interval '1 year'
      else v_start + interval '1 month' end;
    update public.staff_pro_subscription
       set starts_at=v_start, expires_at=v_expiry,
           updated_at=now(), updated_by=auth.uid()
     where subscription_key='shared_staff_pro';
    update public.staff_pro_subscription_payments
       set status='approved', reviewed_at=now(), reviewed_by=auth.uid(),
           review_note=left(coalesce(p_note,''),500)
     where id=p_payment_id;
  else
    update public.staff_pro_subscription_payments
       set status='rejected', reviewed_at=now(), reviewed_by=auth.uid(),
           review_note=left(coalesce(p_note,''),500)
     where id=p_payment_id;
  end if;
  return jsonb_build_object('success',true,'approved',p_approve,
    'plan_type',v_payment.plan_type,'starts_at',case when p_approve then v_start else null end,
    'expires_at',case when p_approve then v_expiry else null end);
end;
$$;
revoke all on function public.staff_pro_subscription_review_payment(uuid,boolean,text) from public, anon;
grant execute on function public.staff_pro_subscription_review_payment(uuid,boolean,text) to authenticated;
