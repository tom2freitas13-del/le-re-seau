-- ============================================================================
-- Chat rooms chosen per zone, drinks for adults
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rooms of a zone (same list as src/lib/salons.ts)
-- ----------------------------------------------------------------------------
create or replace function public.valid_salons(list text[])
returns boolean
language sql
immutable
set search_path = public
as $$
  select count(*) = count(distinct s)
     and coalesce(bool_and(s in ('general', 'sorties', 'sport', 'randonnee', 'velo', 'famille', 'emploi', 'animaux', 'apero', 'plage', 'surf', 'bateau')), true)
  from unnest(list) s;
$$;

alter table public.zones add column if not exists salons text[] not null
  default array['general', 'sorties', 'sport', 'famille', 'emploi'];

-- Île de Ré keeps exactly the rooms it has, in the same order.
update public.zones set salons = array['plage', 'velo', 'surf', 'apero', 'bateau', 'emploi', 'famille', 'general'] where is_default;

alter table public.zones drop constraint if exists zones_salons_known;
alter table public.zones add constraint zones_salons_known check (public.valid_salons(salons));
alter table public.zones drop constraint if exists zones_salons_general;
alter table public.zones add constraint zones_salons_general check ('general' = any (salons));

revoke execute on function public.valid_salons(text[]) from public, anon;
grant execute on function public.valid_salons(text[]) to authenticated;

-- A message goes in a room of its zone. (Replaces the fixed list of 001.)
alter table public.salon_messages drop constraint if exists salon_messages_salon_check;

-- ----------------------------------------------------------------------------
-- 2. Drinks: adults only
-- ----------------------------------------------------------------------------
-- A member without a declared age is not considered an adult.
create or replace function public.viewer_is_adult()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select coalesce(p.age, 0) >= 18 or p.is_admin from public.profiles p where p.user_id = auth.uid()), false);
$$;

revoke execute on function public.viewer_is_adult() from public, anon;
grant execute on function public.viewer_is_adult() to authenticated;

drop policy if exists "Le salon Apéro est réservé aux majeurs" on public.salon_messages;
create policy "Le salon Apéro est réservé aux majeurs"
  on public.salon_messages as restrictive for select to authenticated
  using (salon <> 'apero' or (select public.viewer_is_adult()));

-- Runs after stamp_content_zone (triggers fire in alphabetical order).
create or replace function public.zone_has_salon()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.zones z where z.id = new.zone_id and new.salon = any (z.salons)) then
    raise exception 'Ce salon n''existe pas dans ta communauté.' using errcode = 'check_violation';
  end if;
  if new.salon = 'apero' and coalesce((select p.age < 18 and not p.is_admin from public.profiles p where p.user_id = new.user_id), not public.is_admin_user(new.user_id)) then
    raise exception 'Ce salon est réservé aux plus de 18 ans.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists zone_has_salon on public.salon_messages;
create trigger zone_has_salon
  before insert on public.salon_messages
  for each row execute procedure public.zone_has_salon();

create or replace function public.notify_all_new_salon_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  sender_name text;
  shared_secret text;
  recipient record;
begin
  select name into sender_name from public.profiles where user_id = new.user_id;
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in
    select r.user_id from public.zone_push_recipients(new.zone_id, new.user_id) r
    where new.salon <> 'apero'
       or exists (select 1 from public.profiles p where p.user_id = r.user_id and (p.age >= 18 or p.is_admin))
  loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', recipient.user_id,
        'title', '💬 ' || coalesce(sender_name, 'Quelqu''un') || ' — #' || new.salon,
        'body', left(new.content, 120),
        'url', '/discussions'
      )
    );
  end loop;
  return new;
end;
$$;

create or replace function public.apero_is_for_adults()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.category = 'apero' then
    if (tg_op = 'INSERT' or old.category is distinct from 'apero')
       and coalesce((select age from public.profiles where user_id = new.author_id), 0) < 18
       and not public.is_admin_user(new.author_id) then
      raise exception 'Il faut avoir au moins 18 ans pour organiser un apéro.' using errcode = 'insufficient_privilege';
    end if;
    new.min_age := greatest(coalesce(new.min_age, 0), 18);
  end if;
  return new;
end;
$$;

drop trigger if exists apero_is_for_adults on public.activities;
create trigger apero_is_for_adults
  before insert or update of category, min_age on public.activities
  for each row execute procedure public.apero_is_for_adults();

update public.activities set min_age = 18 where category = 'apero' and coalesce(min_age, 0) < 18;

-- Nobody is told about an outing they are too young to join.
create or replace function public.notify_nearby_activity()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  shared_secret text;
  resident record;
begin
  if new.location is null and new.latitude is null then
    return new;
  end if;

  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';

  for resident in
    select p.user_id
    from public.profiles p
    where p.user_id <> new.author_id
      and p.is_banned = false
      and (coalesce(new.min_age, 0) = 0 or p.age >= new.min_age)
      and exists (select 1 from public.push_subscriptions ps where ps.user_id = p.user_id)
      and public.effective_zone_id(p.user_id) = new.zone_id
      and not public.is_blocked_between(p.user_id, new.author_id)
      and (
        (new.latitude is not null and new.longitude is not null and p.latitude is not null
          -- Pré-filtre (rayon max 100 km ≈ 0,9° de latitude) pour profiter de l'index.
          and p.latitude between new.latitude - 0.9 and new.latitude + 0.9
          and public.distance_km(p.latitude, p.longitude, new.latitude, new.longitude) <= p.search_radius_km)
        or
        ((new.latitude is null or p.latitude is null)
          and p.city is not null and new.location ilike '%' || p.city || '%')
      )
  loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', resident.user_id,
        'title', '📍 Une activité près de chez toi',
        'body', new.title,
        'url', '/activities/' || new.id::text
      )
    );
  end loop;

  return new;
end;
$$;

revoke execute on function
  public.zone_has_salon(), public.notify_all_new_salon_message(), public.apero_is_for_adults(), public.notify_nearby_activity()
  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Replaced by public_zones(), which hides counts under five
-- ----------------------------------------------------------------------------
drop view if exists public.city_member_counts;
