-- Local agenda: markets, festivals, concerts… of a zone, added by its staff
-- (admins, moderators of the zone) and read by its members. Unlike outings,
-- nobody signs up: an event is information, with an optional link.

create table if not exists public.local_events (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones(id) on delete cascade,
  title text not null,
  description text,
  starts_on date not null,
  ends_on date,
  time_text text,
  place text,
  url text,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint local_events_title check (char_length(trim(title)) between 1 and 100),
  constraint local_events_description check (description is null or char_length(description) <= 600),
  constraint local_events_dates check (ends_on is null or (ends_on >= starts_on and ends_on - starts_on <= 92)),
  constraint local_events_time check (time_text is null or char_length(time_text) <= 40),
  constraint local_events_place check (place is null or char_length(place) <= 120),
  constraint local_events_url check (url is null or (url ~* '^https?://[^\s]+$' and char_length(url) <= 300))
);

create index if not exists idx_local_events_zone_start on public.local_events (zone_id, starts_on);

alter table public.local_events enable row level security;

drop policy if exists "Les membres lisent l'agenda" on public.local_events;
create policy "Les membres lisent l'agenda"
  on public.local_events for select to authenticated
  using (true);

drop policy if exists "L'équipe de la zone ajoute des événements" on public.local_events;
create policy "L'équipe de la zone ajoute des événements"
  on public.local_events for insert to authenticated
  with check (created_by = auth.uid() and (public.is_admin_user(auth.uid()) or public.is_zone_moderator(auth.uid(), zone_id)));

drop policy if exists "L'équipe de la zone modifie les événements" on public.local_events;
create policy "L'équipe de la zone modifie les événements"
  on public.local_events for update to authenticated
  using (public.is_admin_user(auth.uid()) or public.is_zone_moderator(auth.uid(), zone_id))
  with check (public.is_admin_user(auth.uid()) or public.is_zone_moderator(auth.uid(), zone_id));

drop policy if exists "L'équipe de la zone retire les événements" on public.local_events;
create policy "L'équipe de la zone retire les événements"
  on public.local_events for delete to authenticated
  using (public.is_admin_user(auth.uid()) or public.is_zone_moderator(auth.uid(), zone_id));

revoke all on public.local_events from anon;
