-- ============================================================================
-- Places of a zone: imported by an admin from the national map (IGN BD TOPO)
-- ============================================================================
-- Imported places are marked as such (source, source_id): their open licence
-- (Etalab 2.0) asks to name the source wherever they are shown.

alter table public.points_of_interest
  add column if not exists commune_code text check (commune_code is null or commune_code ~ '^([0-9]{2}|2A|2B)[0-9]{3}$'),
  add column if not exists source text not null default 'manual' check (source in ('manual', 'ign')),
  add column if not exists source_id text;

create unique index if not exists points_of_interest_source on public.points_of_interest (source, source_id) where source_id is not null;
create index if not exists idx_points_of_interest_commune on public.points_of_interest (commune_code);

alter table public.points_of_interest drop constraint if exists points_of_interest_category_check;
alter table public.points_of_interest add constraint points_of_interest_category_check check (category in (
  'plage', 'nature', 'parc', 'velo', 'culture', 'patrimoine', 'surf', 'apero', 'sport', 'bateau', 'marche', 'festival'
));

-- Places entered by hand: the commune of their zone named in their address
-- (the longest name, "La Flotte" being part of other words).
update public.points_of_interest p
   set commune_code = (
     select c.commune_code from public.zone_communes c
      where c.zone_id = p.zone_id and p.address ilike '%' || c.name || '%'
      order by char_length(c.name) desc limit 1)
 where p.commune_code is null;

-- ----------------------------------------------------------------------------
-- Importing (at most 100 at a time, 300 imported places per zone)
-- ----------------------------------------------------------------------------
create or replace function public.admin_import_places(zid uuid, places jsonb)
returns table (added int, skipped int)
language plpgsql
security definer set search_path = public
as $$
declare
  p jsonb;
  n_added int := 0;
  n_skipped int := 0;
  existing int;
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(places) <> 'array' or jsonb_array_length(places) > 100 then
    raise exception '100 lieux au maximum à la fois.';
  end if;
  select count(*) into existing from public.points_of_interest where zone_id = zid and source = 'ign';

  for p in select * from jsonb_array_elements(places) loop
    if not exists (select 1 from public.zone_communes c where c.zone_id = zid and c.commune_code = p ->> 'commune_code')
       or exists (select 1 from public.points_of_interest x where x.source = 'ign' and x.source_id = p ->> 'source_id')
       or exists (select 1 from public.points_of_interest x
                   where x.zone_id = zid and lower(x.name) = lower(btrim(p ->> 'name'))
                     and public.distance_km(x.latitude, x.longitude, (p ->> 'latitude')::double precision, (p ->> 'longitude')::double precision) < 0.5) then
      n_skipped := n_skipped + 1;
      continue;
    end if;
    if existing + n_added >= 300 then
      raise exception '300 lieux importés au maximum par zone.';
    end if;
    insert into public.points_of_interest (zone_id, name, category, description, description_en, address, latitude, longitude, commune_code, source, source_id)
    values (zid, left(btrim(p ->> 'name'), 100), p ->> 'category', left(coalesce(p ->> 'description', ''), 500), left(p ->> 'description_en', 500),
            left(coalesce(p ->> 'address', ''), 200), (p ->> 'latitude')::double precision, (p ->> 'longitude')::double precision,
            p ->> 'commune_code', 'ign', p ->> 'source_id');
    n_added := n_added + 1;
  end loop;
  return query select n_added, n_skipped;
end;
$$;

create or replace function public.admin_delete_place(place uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.points_of_interest where id = place and source = 'ign';
  if not found then
    raise exception 'Seul un lieu importé peut être retiré ici.';
  end if;
end;
$$;

revoke execute on function public.admin_import_places(uuid, jsonb), public.admin_delete_place(uuid) from public, anon;
grant execute on function public.admin_import_places(uuid, jsonb), public.admin_delete_place(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Public pages: places counted by commune instead of by address text
-- ----------------------------------------------------------------------------
create or replace function public.public_zones(only_slug text default null)
returns table (id uuid, slug text, name text, status text, member_count int, communes jsonb)
language sql
stable
security definer set search_path = public
as $$
  with counts as (
    select p.commune_code, p.zone_id, count(*)::int as n
    from public.profiles p
    where p.commune_code is not null and p.name is not null and p.is_banned = false
    group by p.commune_code, p.zone_id
  )
  select z.id, z.slug, z.name, z.status,
    (select case when coalesce(sum(n), 0) < 5 then 0 else sum(n)::int end from counts where counts.zone_id = z.id),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', c.commune_code, 'name', c.name, 'department_code', c.department_code,
        'latitude', c.latitude, 'longitude', c.longitude,
        'member_count', (select case when coalesce(sum(n), 0) < 5 then 0 else sum(n)::int end from counts where counts.commune_code = c.commune_code),
        'place_count', (select count(*)::int from public.points_of_interest p where p.zone_id = z.id and p.commune_code = c.commune_code)
      ) order by c.name)
      from public.zone_communes c where c.zone_id = z.id
    ), '[]'::jsonb)
  from public.zones z
  where only_slug is null or z.slug = only_slug
  order by z.is_default desc, z.name;
$$;
