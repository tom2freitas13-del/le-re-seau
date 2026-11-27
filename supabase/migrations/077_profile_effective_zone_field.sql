-- Champ calculé (computed field PostgREST) : la zone effective d'un profil,
-- filtrable directement depuis l'appli
--   supabase.from('profiles').select('*').eq('effective_zone', zoneId)
-- Même règle que effective_zone_id() (076) : sa zone si elle est ouverte,
-- sinon la zone par défaut. Indispensable pour lister "les membres de ma
-- communauté" : profiles.zone_id seul exclurait les membres hors zone qui,
-- en phase 1, font partie de la communauté par défaut.
create or replace function public.effective_zone(p public.profiles)
returns uuid
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select z.id from public.zones z where z.id = p.zone_id and z.status = 'open'),
    public.default_zone_id()
  );
$$;

-- Classement hebdomadaire d'une zone, calculé côté base. Avant : l'appli
-- chargeait tout le classement national puis envoyait la liste complète des
-- identifiants dans l'URL (.in('user_id', [...])), qui dépasse la longueur
-- maximale d'une URL au-delà de quelques centaines de membres.
-- security invoker : la RLS de profiles s'applique (membres bannis exclus).
create or replace function public.zone_weekly_leaderboard(zid uuid)
returns table (user_id uuid, name text, photo_url text, points_this_week int, total_points int)
language sql
stable
set search_path = public
as $$
  select s.user_id, p.name, p.photo_url, s.points_this_week, s.total_points
  from public.user_points_summary s
  join public.profiles p on p.user_id = s.user_id
  where s.points_this_week > 0
    and public.effective_zone(p) = zid
  order by s.points_this_week desc, s.total_points desc;
$$;
