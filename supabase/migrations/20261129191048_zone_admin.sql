-- ============================================================================
-- Administration des zones (écran Admin → Zones)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Centre de la zone recalculé automatiquement
-- ----------------------------------------------------------------------------
-- Le centre (carte, météo, recherche d'adresse) suit les communes de la zone :
-- moyenne de leurs centres, recalculée à chaque ajout / retrait de commune.
create or replace function public.zones_recompute_centre()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.zones z
     set latitude = c.lat, longitude = c.lng
    from (
      select zone_id, avg(latitude) as lat, avg(longitude) as lng
      from public.zone_communes
      where zone_id in (old.zone_id, new.zone_id)
      group by zone_id
    ) c
   where z.id = c.zone_id;
  return null;
end;
$$;

drop trigger if exists zones_recompute_centre on public.zone_communes;
create trigger zones_recompute_centre
  after insert or update or delete on public.zone_communes
  for each row execute procedure public.zones_recompute_centre();

revoke execute on function public.zones_recompute_centre() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. La zone par défaut ne peut être ni supprimée, ni remplacée par erreur
-- ----------------------------------------------------------------------------
create or replace function public.zones_protect_default()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and old.is_default then
    raise exception 'La zone par défaut ne peut pas être supprimée.';
  end if;
  if tg_op = 'UPDATE' and new.is_default is distinct from old.is_default then
    raise exception 'La zone par défaut ne se change pas depuis l''application.';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists zones_protect_default on public.zones;
create trigger zones_protect_default
  before update or delete on public.zones
  for each row execute procedure public.zones_protect_default();

revoke execute on function public.zones_protect_default() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Vue d'ensemble pour l'écran admin
-- ----------------------------------------------------------------------------
create or replace function public.admin_zone_overview()
returns table (
  id uuid, slug text, name text, status text, is_default boolean,
  latitude double precision, longitude double precision, default_zoom smallint,
  commune_count int, member_count int
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select z.id, z.slug, z.name, z.status, z.is_default, z.latitude, z.longitude, z.default_zoom,
           (select count(*)::int from public.zone_communes c where c.zone_id = z.id),
           (select count(*)::int from public.profiles p where p.zone_id = z.id and p.is_banned = false)
    from public.zones z
    order by z.is_default desc, z.status, z.name;
end;
$$;

-- Où sont les membres qui n'ont pas encore de zone ouverte : aide à décider
-- quelle zone ouvrir ensuite. Agrégats uniquement, aucune donnée individuelle.
create or replace function public.admin_zone_demand(max_rows int default 30)
returns table (
  commune_code text, commune_name text, department_code text,
  waitlist_zone text, member_count int
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select p.commune_code, p.commune_name, p.department_code, z.name, count(*)::int
    from public.profiles p
    left join public.zones z on z.id = p.zone_id
    where p.commune_code is not null
      and p.is_banned = false
      and (z.id is null or z.status <> 'open')
    group by p.commune_code, p.commune_name, p.department_code, z.name
    order by count(*) desc, p.commune_name
    limit greatest(1, least(max_rows, 200));
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Ajout de communes en lot (une intercommunalité entière, par exemple)
-- ----------------------------------------------------------------------------
-- communes : [{ "code", "name", "department_code", "latitude", "longitude" }]
-- Une commune déjà rattachée à une AUTRE zone est ignorée, sauf si
-- move_existing = true (elle est alors déplacée, ses membres suivent).
create or replace function public.admin_add_zone_communes(zid uuid, communes jsonb, move_existing boolean default false)
returns table (added int, moved int, skipped int)
language plpgsql
security definer set search_path = public
as $$
declare
  c jsonb;
  current_zone uuid;
  n_added int := 0;
  n_moved int := 0;
  n_skipped int := 0;
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.zones where id = zid) then
    raise exception 'Zone introuvable.';
  end if;
  if jsonb_typeof(communes) <> 'array' or jsonb_array_length(communes) > 1000 then
    raise exception 'Liste de communes invalide.';
  end if;

  for c in select * from jsonb_array_elements(communes) loop
    select zone_id into current_zone from public.zone_communes where commune_code = c->>'code';
    if current_zone is null then
      insert into public.zone_communes (commune_code, zone_id, name, department_code, latitude, longitude)
      values (c->>'code', zid, c->>'name', c->>'department_code',
              (c->>'latitude')::double precision, (c->>'longitude')::double precision);
      n_added := n_added + 1;
    elsif current_zone = zid then
      n_skipped := n_skipped + 1;
    elsif move_existing then
      update public.zone_communes set zone_id = zid where commune_code = c->>'code';
      n_moved := n_moved + 1;
    else
      n_skipped := n_skipped + 1;
    end if;
  end loop;

  return query select n_added, n_moved, n_skipped;
end;
$$;

revoke execute on function public.admin_zone_overview() from public, anon;
revoke execute on function public.admin_zone_demand(int) from public, anon;
revoke execute on function public.admin_add_zone_communes(uuid, jsonb, boolean) from public, anon;
grant execute on function public.admin_zone_overview() to authenticated;
grant execute on function public.admin_zone_demand(int) to authenticated;
grant execute on function public.admin_add_zone_communes(uuid, jsonb, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Fonctions de trigger créées après 078 (076, 079) : retirées de l'API
-- ----------------------------------------------------------------------------
-- En production, 078 a été appliquée avant 076 : on refait la même
-- révocation ici pour que l'état final ne dépende pas de l'ordre d'application.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$$;
