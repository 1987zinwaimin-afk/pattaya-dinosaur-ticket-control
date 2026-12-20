-- Persist Owner-controlled video framing so the Date & Time crop is identical on Owner and Staff devices.
alter table public.festival_media
  add column if not exists display_settings jsonb not null
  default '{"zoom":1,"x":50,"y":50}'::jsonb;

update public.festival_media
set display_settings='{"zoom":1,"x":50,"y":50}'::jsonb
where display_settings is null;
