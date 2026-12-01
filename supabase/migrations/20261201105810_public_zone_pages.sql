-- ============================================================================
-- Public pages: /:zone and /:zone/:commune
-- ============================================================================
-- Aggregates only, and no member count under 5 for a commune (a smaller number
-- could point at someone).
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
        'place_count', (select count(*)::int from public.points_of_interest p where p.zone_id = z.id and p.address ilike '%' || c.name || '%')
      ) order by c.name)
      from public.zone_communes c where c.zone_id = z.id
    ), '[]'::jsonb)
  from public.zones z
  where only_slug is null or z.slug = only_slug
  order by z.is_default desc, z.name;
$$;

revoke execute on function public.public_zones(text) from public;
grant execute on function public.public_zones(text) to anon, authenticated;

-- A zone lives at the root of the site: its address must not hide a page of
-- the app (list checked against the routes by supabase/tests/public-zones.test.ts).
alter table public.zones drop constraint if exists zones_slug_not_reserved;
alter table public.zones add constraint zones_slug_not_reserved check (slug not in (
  'about', 'activities', 'admin', 'api', 'assets', 'auth', 'become-moderator', 'chat', 'community-rules', 'decisions',
  'discussions', 'groups', 'images', 'index', 'jobs', 'legal-notice', 'manifest', 'map', 'notifications', 'privacy',
  'profile', 'reset-password', 'robots', 'settings', 'sitemap', 'social', 'sw', 'terms', 'welcome'
));
