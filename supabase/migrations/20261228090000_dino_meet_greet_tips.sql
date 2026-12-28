create table if not exists public.dino_meet_greet_tips (
  id uuid primary key default gen_random_uuid(),
  business_date date not null,
  entry_no smallint not null default 1 check (entry_no between 1 and 5),
  received_at time without time zone not null,
  amount numeric(12,2) not null check (amount > 0),
  created_by uuid not null references auth.users(id),
  created_by_name text not null default '',
  created_by_staff_id text,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint dino_meet_greet_tips_day_slot_unique unique (business_date, entry_no)
);

alter table public.dino_meet_greet_tips enable row level security;

create or replace function public.assign_dino_meet_greet_tip_slot()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_slot smallint;
begin
  if tg_op = 'INSERT' then
    if not public.ticket_control_is_owner()
       and new.business_date <> (now() at time zone 'Asia/Bangkok')::date then
      raise exception 'Staff may only add tips for the current Thailand business date.';
    end if;

    perform pg_advisory_xact_lock(hashtext(new.business_date::text)::bigint);

    select candidate::smallint into v_slot
    from generate_series(1, 5) as candidate
    where not exists (
      select 1 from public.dino_meet_greet_tips existing
      where existing.business_date = new.business_date
        and existing.entry_no = candidate
    )
    order by candidate
    limit 1;

    if v_slot is null then
      raise exception 'A maximum of five tip entries is allowed per day.';
    end if;

    new.entry_no := v_slot;
    select coalesce(nullif(trim(p.display_name), ''), 'Staff'),
           p.staff_id
      into new.created_by_name, new.created_by_staff_id
    from public.profiles p
    where p.id = new.created_by;

    new.created_by_name := coalesce(nullif(trim(new.created_by_name), ''), 'Staff');
    new.updated_by := new.created_by;
  else
    new.updated_by := auth.uid();
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists dino_meet_greet_tips_assign_slot on public.dino_meet_greet_tips;
create trigger dino_meet_greet_tips_assign_slot
before insert or update on public.dino_meet_greet_tips
for each row execute function public.assign_dino_meet_greet_tip_slot();

drop policy if exists "Active owner and staff read Dino Meet Greet tips" on public.dino_meet_greet_tips;
create policy "Active owner and staff read Dino Meet Greet tips"
on public.dino_meet_greet_tips for select to authenticated
using (
  public.ticket_control_is_owner()
  or (private.staff_site_access_is_open() and private.current_user_is_active_staff())
);

drop policy if exists "Active owner and staff add Dino Meet Greet tips" on public.dino_meet_greet_tips;
create policy "Active owner and staff add Dino Meet Greet tips"
on public.dino_meet_greet_tips for insert to authenticated
with check (
  created_by = auth.uid()
  and (
    public.ticket_control_is_owner()
    or (private.staff_site_access_is_open() and private.current_user_is_active_staff())
  )
);

drop policy if exists "Owner manages Dino Meet Greet tips" on public.dino_meet_greet_tips;
create policy "Owner manages Dino Meet Greet tips"
on public.dino_meet_greet_tips for update to authenticated
using (public.ticket_control_is_owner())
with check (public.ticket_control_is_owner());

drop policy if exists "Owner deletes Dino Meet Greet tips" on public.dino_meet_greet_tips;
create policy "Owner deletes Dino Meet Greet tips"
on public.dino_meet_greet_tips for delete to authenticated
using (public.ticket_control_is_owner());

grant select, insert, update, delete on public.dino_meet_greet_tips to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'dino_meet_greet_tips'
  ) then
    alter publication supabase_realtime add table public.dino_meet_greet_tips;
  end if;
end
$$;
