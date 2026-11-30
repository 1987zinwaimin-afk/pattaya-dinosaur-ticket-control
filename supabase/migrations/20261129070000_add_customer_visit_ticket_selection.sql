alter table public.customer_visit_logs
  add column if not exists ticket_items jsonb not null default '[]'::jsonb;

alter table public.customer_visit_logs
  drop constraint if exists customer_visit_logs_visitor_type_check;

alter table public.customer_visit_logs
  add constraint customer_visit_logs_visitor_type_check
  check (visitor_type = any (array['thai'::text, 'foreign'::text, 'review'::text, 'mixed'::text]));

alter table public.customer_visit_logs
  drop constraint if exists customer_visit_logs_ticket_items_array_check;

alter table public.customer_visit_logs
  add constraint customer_visit_logs_ticket_items_array_check
  check (jsonb_typeof(ticket_items) = 'array');

comment on column public.customer_visit_logs.ticket_items is
  'Snapshot of Entry Department ticket types, selected quantities, names and image URLs for this customer group.';
