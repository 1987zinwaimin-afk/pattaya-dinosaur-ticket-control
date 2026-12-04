alter table public.payroll_settings
  add column if not exists salary_type text not null default 'daily'
    check (salary_type in ('daily','monthly','both')),
  add column if not exists monthly_salary numeric(12,2) not null default 0
    check (monthly_salary >= 0),
  add column if not exists overtime_rate numeric(12,2) not null default 0
    check (overtime_rate >= 0),
  add column if not exists standard_hours_per_day numeric(5,2) not null default 8
    check (standard_hours_per_day > 0 and standard_hours_per_day <= 24);

create table if not exists public.payroll_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  adjustment_type text not null check (adjustment_type in ('overtime','bonus','deduction','advance')),
  amount numeric(12,2) not null check (amount >= 0),
  hours numeric(8,2) not null default 0 check (hours >= 0),
  description text not null default '',
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_adjustments_period_valid check (period_start <= period_end)
);
create index if not exists payroll_adjustments_user_period_idx
  on public.payroll_adjustments(user_id, period_start, period_end, created_at);
alter table public.payroll_adjustments enable row level security;
drop policy if exists "Payroll adjustments owner manage" on public.payroll_adjustments;
create policy "Payroll adjustments owner manage" on public.payroll_adjustments
  for all to authenticated using (ticket_control_is_owner()) with check (ticket_control_is_owner());

create table if not exists public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  calculation jsonb not null default '{}'::jsonb,
  gross_amount numeric(12,2) not null default 0 check (gross_amount >= 0),
  deduction_amount numeric(12,2) not null default 0 check (deduction_amount >= 0),
  net_amount numeric(12,2) not null default 0 check (net_amount >= 0),
  approval_status text not null default 'draft' check (approval_status in ('draft','approved')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  is_locked boolean not null default false,
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  paid_at timestamptz,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  note text not null default '',
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_periods_period_valid check (period_start <= period_end),
  constraint payroll_periods_paid_lte_net check (paid_amount <= net_amount)
);
create unique index if not exists payroll_periods_user_period_uidx
  on public.payroll_periods(user_id, period_start, period_end);
create index if not exists payroll_periods_period_idx
  on public.payroll_periods(period_start desc, period_end desc);
alter table public.payroll_periods enable row level security;
drop policy if exists "Payroll periods owner manage" on public.payroll_periods;
create policy "Payroll periods owner manage" on public.payroll_periods
  for all to authenticated using (ticket_control_is_owner()) with check (ticket_control_is_owner());