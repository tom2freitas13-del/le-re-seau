-- Second sign-in step for staff (admins, site owner, zone moderators).
--
-- Once a staff member has set up an authenticator app (Supabase Auth MFA,
-- TOTP), a password alone no longer gives their powers: the session must also
-- have passed the second step (claim aal = 'aal2' in the JWT). Staff without an
-- app keep their powers; the app asks them to set one up.
--
-- Every staff check goes through is_admin_user / is_site_owner /
-- is_zone_moderator, so the rule lives in one place. The policies that still
-- read profiles.is_admin by themselves are rewritten with is_admin_user.

create or replace function public.session_passed_second_step()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.session_passed_second_step() from public, anon;
grant execute on function public.session_passed_second_step() to authenticated, service_role;

-- What someone else is (uid <> auth.uid()) does not depend on the session of
-- the one asking; the powers of the person signed in do.
create or replace function public.is_admin_user(uid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case
    when not coalesce((select is_admin from public.profiles where user_id = uid), false) then false
    when uid is distinct from auth.uid() then true
    else public.session_passed_second_step()
  end;
$$;

create or replace function public.is_site_owner(uid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case
    when not coalesce((select is_owner from public.profiles where user_id = uid), false) then false
    when uid is distinct from auth.uid() then true
    else public.session_passed_second_step()
  end;
$$;

-- A banned member loses moderation rights at once (unchanged).
create or replace function public.is_zone_moderator(uid uuid, zid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case
    when not exists (
      select 1
      from public.zone_moderators m
      join public.profiles p on p.user_id = m.user_id
      where m.user_id = uid and m.zone_id = zid and p.is_banned = false
    ) then false
    when uid is distinct from auth.uid() then true
    else public.session_passed_second_step()
  end;
$$;

-- Policies that read the admin flag by themselves -------------------------
drop policy if exists "Les admins peuvent modifier n'importe quel profil (ban)" on public.profiles;
create policy "Les admins peuvent modifier n'importe quel profil (ban)"
  on public.profiles for update to authenticated
  using (public.is_admin_user(auth.uid()));

drop policy if exists "L'auteur ou un admin peut supprimer une activité" on public.activities;
create policy "L'auteur ou un admin peut supprimer une activité"
  on public.activities for delete to authenticated
  using (auth.uid() = author_id or public.is_admin_user(auth.uid()));

drop policy if exists "Seul un admin peut supprimer un avis" on public.poi_reviews;
create policy "Seul un admin peut supprimer un avis"
  on public.poi_reviews for delete to authenticated
  using (public.is_admin_user(auth.uid()));

drop policy if exists "Un admin ou l'auteur peut supprimer une photo" on public.feed_posts;
create policy "Un admin ou l'auteur peut supprimer une photo"
  on public.feed_posts for delete to authenticated
  using (auth.uid() = author_id or public.is_admin_user(auth.uid()));

drop policy if exists "Un admin ou l'auteur peut supprimer un commentaire" on public.feed_comments;
create policy "Un admin ou l'auteur peut supprimer un commentaire"
  on public.feed_comments for delete to authenticated
  using (auth.uid() = author_id or public.is_admin_user(auth.uid()));

drop policy if exists "Un admin peut supprimer n'importe quelle photo de fil" on storage.objects;
create policy "Un admin peut supprimer n'importe quelle photo de fil"
  on storage.objects for delete to authenticated
  using (bucket_id = 'feed-photos' and public.is_admin_user(auth.uid()));

drop policy if exists "Les admins voient tous les signalements" on public.reports;
create policy "Les admins voient tous les signalements"
  on public.reports for select to authenticated
  using (public.is_admin_user(auth.uid()));

drop policy if exists "Les admins peuvent traiter les signalements" on public.reports;
create policy "Les admins peuvent traiter les signalements"
  on public.reports for update to authenticated
  using (public.is_admin_user(auth.uid()));
