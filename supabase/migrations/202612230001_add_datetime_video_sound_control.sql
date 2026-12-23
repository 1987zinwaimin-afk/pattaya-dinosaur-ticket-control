-- Add a single Owner-controlled audio preference to the existing shared Date-Time layout row.
-- Existing Owner-only UPDATE and active-team SELECT RLS policies remain in force.
ALTER TABLE public.pdk_datetime_layout
  ADD COLUMN IF NOT EXISTS sound_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.pdk_datetime_layout.sound_enabled IS
  'Owner-controlled Date-Time festival video audio state shared with active Staff via Supabase Realtime';
