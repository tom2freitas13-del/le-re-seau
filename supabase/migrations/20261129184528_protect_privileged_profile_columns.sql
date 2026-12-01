-- FAILLE CRITIQUE (introduite par 072) : la policy UPDATE de profiles laisse
-- chaque membre modifier SA ligne, toutes colonnes confondues. Le garde-fou
-- de 052 protégeait is_pro / is_admin / is_banned, mais pas is_owner ajouté
-- en 072 : n'importe quel membre pouvait faire
--   update profiles set is_owner = true where user_id = <lui-même>
-- et lire ensuite toutes les conversations privées du site.
--
-- Correctifs :
--   * is_owner n'est modifiable que par le propriétaire actuel (un admin ne
--     peut pas se l'attribuer : c'est tout l'intérêt du rôle) ;
--   * is_admin / is_banned / is_pro restent réservés aux admins ;
--   * les contextes "backend" (SQL Editor, service role, tâches planifiées),
--     où aucun utilisateur n'est connecté (auth.uid() nul), ne sont plus
--     bloqués. Un visiteur anonyme ne peut de toute façon rien modifier dans
--     profiles (aucune policy UPDATE pour anon).
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security invoker
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.is_owner is distinct from old.is_owner
     and not public.is_site_owner(auth.uid()) then
    raise exception 'Seul le propriétaire du site peut modifier ce statut.';
  end if;

  -- referral_count / referred_by : posés par les triggers d'inscription ;
  -- modifiables à la main, ils permettaient de s'offrir le badge Ambassadeur.
  if (new.is_pro is distinct from old.is_pro
      or new.is_admin is distinct from old.is_admin
      or new.is_banned is distinct from old.is_banned
      or new.referral_count is distinct from old.referral_count
      or new.referred_by is distinct from old.referred_by)
     and not public.is_admin_user(auth.uid()) then
    raise exception 'Seul un administrateur peut modifier ce statut.';
  end if;

  return new;
end;
$$;

-- Le trigger (052) ne couvrait que les UPDATE : à l'INSERT, un membre qui
-- crée sa propre ligne de profil pourrait aussi s'attribuer ces drapeaux.
drop trigger if exists protect_profile_privileged_columns_on_insert on public.profiles;
create or replace function public.protect_profile_privileged_columns_on_insert()
returns trigger
language plpgsql
security invoker
as $$
begin
  if auth.uid() is not null
     and (new.is_owner or new.is_admin or new.is_banned or new.is_pro) then
    raise exception 'Statut réservé à l''administration.';
  end if;
  return new;
end;
$$;

create trigger protect_profile_privileged_columns_on_insert
  before insert on public.profiles
  for each row execute procedure public.protect_profile_privileged_columns_on_insert();
