-- Permit zero-value tip records while continuing to reject negative amounts.
-- Existing rows are preserved; no data is rewritten.
alter table public.dino_meet_greet_tips
  drop constraint if exists dino_meet_greet_tips_amount_check;

alter table public.dino_meet_greet_tips
  add constraint dino_meet_greet_tips_amount_check
  check (amount >= 0);
