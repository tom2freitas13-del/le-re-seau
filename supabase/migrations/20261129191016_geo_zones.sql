-- ============================================================================
-- Fondations géographiques pour l'ouverture nationale
-- ============================================================================
-- Jusqu'ici, tout le site était une seule communauté (l'Île de Ré) : le profil
-- ne pouvait choisir qu'un des 10 villages, et chaque contenu (fil, forum,
-- salons, activités, annonces, stories) était visible et notifié à tous.
--
-- Ce fichier introduit :
--   * des ZONES (une communauté locale : "Île de Ré", plus tard "Lyon"…),
--     ouvertes ou en liste d'attente, composées de communes (code INSEE) ;
--   * la localisation du profil à la commune près (jamais de GPS précis :
--     on stocke les coordonnées du centre de la commune) + un rayon de
--     recherche ;
--   * le rattachement de chaque contenu à une zone, posé côté serveur à
--     partir de l'auteur (impossible à falsifier depuis le client) ;
--   * des notifications push limitées à la zone (avant : chaque message de
--     salon / post du forum / photo partait à TOUS les inscrits, un appel
--     HTTP par personne dans la transaction).
--
-- Comportement pendant la phase 1 : l'Île de Ré est la zone par défaut. Tout
-- membre sans zone ouverte (commune hors zone, ou pas de commune) continue de
-- voir et d'alimenter la communauté de Ré, exactement comme aujourd'hui.

-- ----------------------------------------------------------------------------
-- 1. Zones et communes qui les composent
-- ----------------------------------------------------------------------------
create table if not exists public.zones (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 80),
  status text not null default 'waitlist' check (status in ('open', 'waitlist')),
  is_default boolean not null default false,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  default_zoom smallint not null default 12 check (default_zoom between 5 and 18),
  created_at timestamptz not null default now()
);

-- Une seule zone par défaut, et elle doit être ouverte.
create unique index if not exists zones_single_default on public.zones (is_default) where is_default;
alter table public.zones drop constraint if exists zones_default_is_open;
alter table public.zones add constraint zones_default_is_open check (not is_default or status = 'open');

create table if not exists public.zone_communes (
  -- Code officiel INSEE (5 caractères ; la Corse utilise 2A / 2B).
  commune_code text primary key check (commune_code ~ '^([0-9]{2}|2A|2B)[0-9]{3}$'),
  zone_id uuid not null references public.zones(id) on delete cascade,
  name text not null,
  department_code text not null check (department_code ~ '^([0-9]{2,3}|2A|2B)$'),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180)
);

create index if not exists idx_zone_communes_zone on public.zone_communes (zone_id);

alter table public.zones enable row level security;
alter table public.zone_communes enable row level security;

-- Données publiques par nature (pages ville, liste d'attente…).
drop policy if exists "Les zones sont publiques" on public.zones;
create policy "Les zones sont publiques"
  on public.zones for select to anon, authenticated using (true);

drop policy if exists "Seuls les admins gèrent les zones" on public.zones;
create policy "Seuls les admins gèrent les zones"
  on public.zones for all to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));

drop policy if exists "Les communes des zones sont publiques" on public.zone_communes;
create policy "Les communes des zones sont publiques"
  on public.zone_communes for select to anon, authenticated using (true);

drop policy if exists "Seuls les admins gèrent les communes des zones" on public.zone_communes;
create policy "Seuls les admins gèrent les communes des zones"
  on public.zone_communes for all to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));

-- Zone historique. Données officielles (API Géo, geo.api.gouv.fr).
insert into public.zones (slug, name, status, is_default, latitude, longitude, default_zoom)
values ('ile-de-re', 'Île de Ré', 'open', true, 46.1833, -1.4167, 12)
on conflict (slug) do nothing;

insert into public.zone_communes (commune_code, zone_id, name, department_code, latitude, longitude)
select c.code, z.id, c.name, '17', c.lat, c.lng
from public.zones z
cross join (values
  ('17019', 'Ars-en-Ré',                  46.2121, -1.5084),
  ('17051', 'Le Bois-Plage-en-Ré',        46.1811, -1.3782),
  ('17121', 'La Couarde-sur-Mer',         46.1994, -1.4403),
  ('17161', 'La Flotte',                  46.1829, -1.3194),
  ('17207', 'Loix',                       46.2202, -1.4468),
  ('17286', 'Les Portes-en-Ré',           46.2423, -1.4988),
  ('17297', 'Rivedoux-Plage',             46.1587, -1.2791),
  ('17318', 'Saint-Clément-des-Baleines', 46.2355, -1.5386),
  ('17360', 'Sainte-Marie-de-Ré',         46.1559, -1.3232),
  ('17369', 'Saint-Martin-de-Ré',         46.1987, -1.3714)
) as c(code, name, lat, lng)
where z.slug = 'ile-de-re'
on conflict (commune_code) do nothing;

-- ----------------------------------------------------------------------------
-- 1 bis. Colonnes de localisation du profil (utilisées par les fonctions du §2)
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists commune_code text check (commune_code is null or commune_code ~ '^([0-9]{2}|2A|2B)[0-9]{3}$'),
  add column if not exists commune_name text,
  add column if not exists department_code text,
  add column if not exists latitude double precision check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision check (longitude is null or longitude between -180 and 180),
  add column if not exists search_radius_km smallint not null default 25 check (search_radius_km between 5 and 100),
  add column if not exists zone_id uuid references public.zones(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 2. Outils : distance et zone effective
-- ----------------------------------------------------------------------------
-- Distance orthodromique (formule de haversine), en km. Suffisante à
-- l'échelle d'un pays ; pas besoin de PostGIS pour comparer des rayons.
create or replace function public.distance_km(lat1 double precision, lon1 double precision,
                                              lat2 double precision, lon2 double precision)
returns double precision
language sql
immutable
parallel safe
as $$
  select 2 * 6371 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)
  )));
$$;

create or replace function public.default_zone_id()
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select id from public.zones where is_default;
$$;

-- Zone dont un membre voit et alimente les contenus : sa zone si elle est
-- ouverte, sinon la zone par défaut (phase 1 : pas encore d'écran
-- "liste d'attente", tout le monde hors zone reste sur Ré).
create or replace function public.effective_zone_id(uid uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select z.id
       from public.profiles p
       join public.zones z on z.id = p.zone_id
      where p.user_id = uid and z.status = 'open'),
    public.default_zone_id()
  );
$$;

-- Zone de l'utilisateur connecté (la zone par défaut pour un visiteur).
create or replace function public.my_zone()
returns setof public.zones
language sql
stable
security definer set search_path = public
as $$
  select * from public.zones where id = public.effective_zone_id(auth.uid());
$$;

-- ----------------------------------------------------------------------------
-- 3. Localisation du profil (colonnes créées en 1 bis, plus haut)
-- ----------------------------------------------------------------------------
-- `city` (047) était limitée aux 10 villages de Ré. Elle devient un simple
-- miroir du nom de commune, gardé pour la compatibilité (pages ville,
-- filtre "même ville"…).
alter table public.profiles drop constraint if exists profiles_city_check;

create index if not exists idx_profiles_zone on public.profiles (zone_id);
create index if not exists idx_profiles_lat_lng on public.profiles (latitude, longitude) where latitude is not null;

-- Les champs dérivés (zone, coordonnées, nom) ne se modifient pas à la main :
-- ils sont recalculés depuis la commune. Pour une commune d'une zone, les
-- valeurs officielles de zone_communes priment sur celles envoyées.
create or replace function public.profiles_sync_location()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  zc public.zone_communes%rowtype;
  force_recompute boolean := coalesce(current_setting('app.recompute_location', true), '') = 'on';
begin
  if tg_op = 'UPDATE'
     and not force_recompute
     and new.commune_code is not distinct from old.commune_code
     and new.city is not distinct from old.city then
    -- Rien de géographique n'a changé : on ignore toute tentative de
    -- modifier directement les champs dérivés.
    new.commune_name := old.commune_name;
    new.department_code := old.department_code;
    new.latitude := old.latitude;
    new.longitude := old.longitude;
    new.zone_id := old.zone_id;
    return new;
  end if;

  -- Compatibilité avec l'ancienne interface, qui n'envoie que `city` (nom
  -- d'un village de Ré) : on retrouve la commune correspondante.
  if new.commune_code is null and new.city is not null then
    select commune_code into new.commune_code from public.zone_communes where name = new.city limit 1;
  end if;

  if new.commune_code is null then
    new.commune_name := null;
    new.department_code := null;
    new.latitude := null;
    new.longitude := null;
    new.zone_id := null;
    return new;
  end if;

  select * into zc from public.zone_communes where commune_code = new.commune_code;
  if found then
    new.commune_name := zc.name;
    new.department_code := zc.department_code;
    new.latitude := zc.latitude;
    new.longitude := zc.longitude;
    new.zone_id := zc.zone_id;
  else
    if new.commune_name is null or new.department_code is null
       or new.latitude is null or new.longitude is null then
      raise exception 'Commune incomplète : nom, département et coordonnées sont requis'
        using errcode = 'check_violation';
    end if;
    new.zone_id := null;
  end if;

  new.city := new.commune_name;
  return new;
end;
$$;

drop trigger if exists profiles_sync_location on public.profiles;
create trigger profiles_sync_location
  before insert or update on public.profiles
  for each row execute procedure public.profiles_sync_location();

-- Rattache les membres existants (qui avaient choisi un village de Ré).
select set_config('app.recompute_location', 'on', true);
update public.profiles set city = city where city is not null and commune_code is null;
select set_config('app.recompute_location', 'off', true);

-- Quand un admin ajoute ou retire une commune d'une zone, les membres de
-- cette commune changent de zone automatiquement.
create or replace function public.zone_communes_refresh_profiles()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform set_config('app.recompute_location', 'on', true);
  update public.profiles
     set commune_code = commune_code
   where commune_code in (old.commune_code, new.commune_code);
  perform set_config('app.recompute_location', 'off', true);
  return null;
end;
$$;

drop trigger if exists zone_communes_refresh_profiles on public.zone_communes;
create trigger zone_communes_refresh_profiles
  after insert or update or delete on public.zone_communes
  for each row execute procedure public.zone_communes_refresh_profiles();

-- ----------------------------------------------------------------------------
-- 4. Rattachement des contenus à une zone
-- ----------------------------------------------------------------------------
-- La zone d'un contenu est celle de son auteur au moment de la publication,
-- calculée côté serveur (une valeur envoyée par le client est ignorée) et
-- figée ensuite.
create or replace function public.stamp_content_zone()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    new.zone_id := old.zone_id;
  else
    new.zone_id := public.effective_zone_id((to_jsonb(new) ->> tg_argv[0])::uuid);
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('activities',     'author_id'),
      ('feed_posts',     'author_id'),
      ('forum_posts',    'author_id'),
      ('salon_messages', 'user_id'),
      ('job_offers',     'author_id'),
      ('job_requests',   'author_id'),
      ('stories',        'user_id')
    ) as v(tbl, author_col)
  loop
    execute format('alter table public.%I add column if not exists zone_id uuid references public.zones(id)', t.tbl);
    -- Tout le contenu existant appartient à la communauté historique.
    execute format('update public.%I set zone_id = public.default_zone_id() where zone_id is null', t.tbl);
    execute format('alter table public.%I alter column zone_id set not null', t.tbl);
    execute format('create index if not exists %I on public.%I (zone_id, created_at desc)', 'idx_' || t.tbl || '_zone', t.tbl);
    execute format('drop trigger if exists stamp_content_zone on public.%I', t.tbl);
    execute format('create trigger stamp_content_zone before insert or update of zone_id on public.%I '
                   'for each row execute procedure public.stamp_content_zone(%L)', t.tbl, t.author_col);
  end loop;
end;
$$;

-- Les salons sont désormais propres à chaque zone (#plage de Ré ≠ #plage de Lyon).
create index if not exists idx_salon_messages_zone_salon on public.salon_messages (zone_id, salon, created_at desc);

-- Points d'intérêt : gérés par les admins, pas d'auteur. Zone par défaut si
-- non précisée ; un admin peut les déplacer d'une zone à l'autre.
alter table public.points_of_interest add column if not exists zone_id uuid references public.zones(id);
update public.points_of_interest set zone_id = public.default_zone_id() where zone_id is null;
alter table public.points_of_interest alter column zone_id set not null;
alter table public.points_of_interest alter column zone_id set default public.default_zone_id();
create index if not exists idx_points_of_interest_zone on public.points_of_interest (zone_id);

-- ----------------------------------------------------------------------------
-- 5. Notifications limitées à la zone
-- ----------------------------------------------------------------------------
-- Destinataires communs : membres de la même zone effective, non bannis,
-- ayant activé les notifications, hors auteur et hors blocage mutuel.
create or replace function public.zone_push_recipients(zid uuid, author uuid)
returns table (user_id uuid)
language sql
stable
security definer set search_path = public
as $$
  select distinct p.user_id
  from public.profiles p
  join public.push_subscriptions ps on ps.user_id = p.user_id
  where p.user_id <> author
    and p.is_banned = false
    and public.effective_zone_id(p.user_id) = zid
    and not public.is_blocked_between(p.user_id, author);
$$;

-- Usage interne (triggers de notification) uniquement : la liste des membres
-- d'une zone ayant activé les notifications ne doit pas être lisible via l'API.
revoke execute on function public.zone_push_recipients(uuid, uuid) from public, anon, authenticated;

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
  for recipient in select * from public.zone_push_recipients(new.zone_id, new.user_id) loop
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

create or replace function public.notify_all_new_forum_post()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author_name text;
  shared_secret text;
  recipient record;
begin
  select name into author_name from public.profiles where user_id = new.author_id;
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in select * from public.zone_push_recipients(new.zone_id, new.author_id) loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', recipient.user_id,
        'title', '📰 Nouveau post de ' || coalesce(author_name, 'Quelqu''un'),
        'body', left(new.content, 120),
        'url', '/discussions'
      )
    );
  end loop;
  return new;
end;
$$;

create or replace function public.notify_all_new_feed_post()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author_name text;
  shared_secret text;
  recipient record;
begin
  select name into author_name from public.profiles where user_id = new.author_id;
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in select * from public.zone_push_recipients(new.zone_id, new.author_id) loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', recipient.user_id,
        'title', '📸 ' || coalesce(author_name, 'Quelqu''un') || ' a publié une nouvelle photo',
        'body', coalesce(left(new.caption, 120), 'À voir sur le fil de la communauté !'),
        'url', '/'
      )
    );
  end loop;
  return new;
end;
$$;

-- Notification in-app (cloche) d'une nouvelle photo : même périmètre, sans
-- condition d'abonnement push.
create or replace function public.notify_inbox_new_post()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author_name text;
begin
  select name into author_name from public.profiles where user_id = new.author_id;
  insert into public.notifications (user_id, type, title, body, link)
  select p.user_id, 'new_post', coalesce(author_name, 'Quelqu''un') || ' a publié une photo', new.caption, '/'
  from public.profiles p
  where p.user_id <> new.author_id
    and p.is_banned = false
    and public.effective_zone_id(p.user_id) = new.zone_id
    and not public.is_blocked_between(p.user_id, new.author_id);
  return new;
end;
$$;

-- Activité près de chez soi : distance entre le lieu de l'activité et la
-- commune du membre, dans SON rayon. Repli sur l'ancienne correspondance
-- par nom de ville quand l'activité n'a pas de coordonnées.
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

-- Relance hebdomadaire : chaque membre n'est relancé que s'il y a eu de
-- nouvelles activités dans SA zone.
create or replace function public.send_weekly_digest()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  shared_secret text;
  recipient record;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';

  for recipient in
    with zone_counts as (
      select zone_id, count(*) as n
      from public.activities
      where created_at >= now() - interval '7 days'
      group by zone_id
    ), subscribers as (
      select distinct p.user_id, public.effective_zone_id(p.user_id) as zone_id
      from public.push_subscriptions ps
      join public.profiles p on p.user_id = ps.user_id
      where p.is_banned = false
    )
    select s.user_id, zc.n
    from subscribers s
    join zone_counts zc on zc.zone_id = s.zone_id
  loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', recipient.user_id,
        'title', '📅 Ça bouge sur Le Ré-seau',
        'body', recipient.n || case when recipient.n > 1
          then ' nouvelles activités cette semaine près de chez toi !'
          else ' nouvelle activité cette semaine près de chez toi !' end,
        'url', '/activities'
      )
    );
  end loop;
end;
$$;
