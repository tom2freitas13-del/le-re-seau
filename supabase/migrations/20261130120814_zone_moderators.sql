-- ============================================================================
-- Modérateurs de zone
-- ============================================================================
-- Un modérateur est un membre de confiance nommé par un admin pour UNE zone.
-- Dans cette zone, il peut :
--   * voir et traiter les signalements (contenus publics + profils) ;
--   * supprimer les contenus publics (salons, forum, fil, activités,
--     annonces, stories, commentaires).
-- Il ne peut PAS : bannir un membre (décision globale, réservée aux admins),
-- lire des messages privés ou de groupe, ni agir hors de sa zone. Les
-- signalements de messages privés / de groupe n'ont pas de zone et restent
-- réservés aux admins.

-- ----------------------------------------------------------------------------
-- 0. Réconciliation : policies présentes en production mais absentes du dépôt
-- ----------------------------------------------------------------------------
-- (créées à la main dans le dashboard ; équivalentes à is_admin_user()).
drop policy if exists "Les admins peuvent supprimer n'importe quel message de salon" on public.salon_messages;
create policy "Les admins peuvent supprimer n'importe quel message de salon"
  on public.salon_messages for delete to authenticated using (public.is_admin_user(auth.uid()));
drop policy if exists "Les admins peuvent supprimer n'importe quel post forum" on public.forum_posts;
create policy "Les admins peuvent supprimer n'importe quel post forum"
  on public.forum_posts for delete to authenticated using (public.is_admin_user(auth.uid()));
drop policy if exists "Les admins peuvent supprimer n'importe quel commentaire" on public.forum_comments;
create policy "Les admins peuvent supprimer n'importe quel commentaire"
  on public.forum_comments for delete to authenticated using (public.is_admin_user(auth.uid()));
drop policy if exists "Les admins peuvent supprimer n'importe quelle offre" on public.job_offers;
create policy "Les admins peuvent supprimer n'importe quelle offre"
  on public.job_offers for delete to authenticated using (public.is_admin_user(auth.uid()));
drop policy if exists "Les admins peuvent supprimer n'importe quelle demande" on public.job_requests;
create policy "Les admins peuvent supprimer n'importe quelle demande"
  on public.job_requests for delete to authenticated using (public.is_admin_user(auth.uid()));

-- ----------------------------------------------------------------------------
-- 1. Qui modère quelle zone
-- ----------------------------------------------------------------------------
create table if not exists public.zone_moderators (
  zone_id uuid not null references public.zones(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (zone_id, user_id)
);

create index if not exists idx_zone_moderators_user on public.zone_moderators (user_id);

alter table public.zone_moderators enable row level security;

drop policy if exists "Un admin voit tous les modérateurs, un modérateur ses zones" on public.zone_moderators;
create policy "Un admin voit tous les modérateurs, un modérateur ses zones"
  on public.zone_moderators for select to authenticated
  using (user_id = auth.uid() or public.is_admin_user(auth.uid()));

drop policy if exists "Seuls les admins nomment les modérateurs" on public.zone_moderators;
create policy "Seuls les admins nomment les modérateurs"
  on public.zone_moderators for insert to authenticated
  with check (public.is_admin_user(auth.uid()) and created_by = auth.uid());

drop policy if exists "Seuls les admins retirent les modérateurs" on public.zone_moderators;
create policy "Seuls les admins retirent les modérateurs"
  on public.zone_moderators for delete to authenticated
  using (public.is_admin_user(auth.uid()));

-- Un membre banni perd ses droits de modération immédiatement.
create or replace function public.is_zone_moderator(uid uuid, zid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.zone_moderators m
    join public.profiles p on p.user_id = m.user_id
    where m.user_id = uid and m.zone_id = zid and p.is_banned = false
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Suppression des contenus publics de la zone
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['activities', 'feed_posts', 'forum_posts', 'salon_messages', 'job_offers', 'job_requests', 'stories'] loop
    execute format('drop policy if exists %I on public.%I', 'Les modérateurs de la zone peuvent supprimer', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_zone_moderator(auth.uid(), zone_id))',
                   'Les modérateurs de la zone peuvent supprimer', t);
  end loop;
end;
$$;

-- Commentaires : la zone est celle de la publication commentée.
drop policy if exists "Les modérateurs de la zone peuvent supprimer" on public.forum_comments;
create policy "Les modérateurs de la zone peuvent supprimer"
  on public.forum_comments for delete to authenticated
  using (public.is_zone_moderator(auth.uid(), (select fp.zone_id from public.forum_posts fp where fp.id = post_id)));

drop policy if exists "Les modérateurs de la zone peuvent supprimer" on public.feed_comments;
create policy "Les modérateurs de la zone peuvent supprimer"
  on public.feed_comments for delete to authenticated
  using (public.is_zone_moderator(auth.uid(), (select fp.zone_id from public.feed_posts fp where fp.id = post_id)));

-- ----------------------------------------------------------------------------
-- 3. Signalements rattachés à la zone du contenu signalé
-- ----------------------------------------------------------------------------
alter table public.reports add column if not exists zone_id uuid references public.zones(id) on delete set null;
create index if not exists idx_reports_zone_status on public.reports (zone_id, status, created_at desc);

-- Zone d'un contenu signalé. Les messages privés et de groupe n'en ont pas :
-- leurs signalements restent visibles des seuls admins.
create or replace function public.report_target_zone(ttype text, tid uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select case ttype
    when 'salon_message' then (select zone_id from public.salon_messages where id = tid)
    when 'forum_post'    then (select zone_id from public.forum_posts where id = tid)
    when 'forum_comment' then (select fp.zone_id from public.forum_comments c join public.forum_posts fp on fp.id = c.post_id where c.id = tid)
    when 'feed_post'     then (select zone_id from public.feed_posts where id = tid)
    when 'feed_comment'  then (select fp.zone_id from public.feed_comments c join public.feed_posts fp on fp.id = c.post_id where c.id = tid)
    when 'activity'      then (select zone_id from public.activities where id = tid)
    when 'job_offer'     then (select zone_id from public.job_offers where id = tid)
    when 'job_request'   then (select zone_id from public.job_requests where id = tid)
    -- ProfileCard sends profiles.id, Chat sends the user id.
    when 'profile'       then public.effective_zone_id((select p.user_id from public.profiles p where p.user_id = tid or p.id = tid limit 1))
    else null
  end;
$$;

revoke execute on function public.report_target_zone(text, uuid) from public, anon, authenticated;

-- Signalements déjà existants.
update public.reports set zone_id = public.report_target_zone(target_type, target_id) where zone_id is null;

-- La zone est calculée côté serveur à la création. Ensuite, seuls le statut
-- et le suivi du traitement changent : le contenu d'un signalement (qui,
-- quoi, pourquoi) ne se réécrit pas, et le traitement est attribué à la
-- personne réellement connectée.
create or replace function public.reports_guard()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.zone_id := public.report_target_zone(new.target_type, new.target_id);
    return new;
  end if;

  if new.reporter_id is distinct from old.reporter_id
     or new.target_type is distinct from old.target_type
     or new.target_id is distinct from old.target_id
     or new.target_user_id is distinct from old.target_user_id
     or new.reason is distinct from old.reason
     or new.details is distinct from old.details
     or new.created_at is distinct from old.created_at
     or new.zone_id is distinct from old.zone_id then
    raise exception 'Seul le suivi d''un signalement (statut) peut être modifié.';
  end if;

  if new.status is distinct from old.status and auth.uid() is not null then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists reports_guard on public.reports;
create trigger reports_guard
  before insert or update on public.reports
  for each row execute procedure public.reports_guard();

revoke execute on function public.reports_guard() from public, anon, authenticated;

drop policy if exists "Les modérateurs voient les signalements de leur zone" on public.reports;
create policy "Les modérateurs voient les signalements de leur zone"
  on public.reports for select to authenticated
  using (public.is_zone_moderator(auth.uid(), zone_id));

drop policy if exists "Les modérateurs traitent les signalements de leur zone" on public.reports;
create policy "Les modérateurs traitent les signalements de leur zone"
  on public.reports for update to authenticated
  using (public.is_zone_moderator(auth.uid(), zone_id))
  with check (public.is_zone_moderator(auth.uid(), zone_id));

-- ----------------------------------------------------------------------------
-- 4. Les modérateurs de la zone sont prévenus des nouveaux signalements
-- ----------------------------------------------------------------------------
create or replace function public.notify_admins_new_report()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  recipient record;
  shared_secret text;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in
    select p.user_id from public.profiles p where p.is_admin = true and p.is_banned = false
    union
    select m.user_id from public.zone_moderators m
      join public.profiles p on p.user_id = m.user_id
     where new.zone_id is not null and m.zone_id = new.zone_id and p.is_banned = false
  loop
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object(
        'receiver_id', recipient.user_id,
        'title', '🚩 Nouveau signalement',
        'body', 'Motif : ' || new.reason,
        'url', '/admin'
      )
    );
  end loop;
  return new;
end;
$$;

revoke execute on function public.notify_admins_new_report() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Liste des modérateurs d'une zone (écran admin)
-- ----------------------------------------------------------------------------
create or replace function public.admin_zone_moderators(zid uuid)
returns table (user_id uuid, name text, photo_url text, is_banned boolean, created_at timestamptz)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select m.user_id, p.name, p.photo_url, p.is_banned, m.created_at
    from public.zone_moderators m
    join public.profiles p on p.user_id = m.user_id
    where m.zone_id = zid
    order by p.name;
end;
$$;

revoke execute on function public.admin_zone_moderators(uuid) from public, anon;
grant execute on function public.admin_zone_moderators(uuid) to authenticated;
