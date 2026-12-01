-- La policy INSERT de messages (043) vérifie les blocages avec un sous-select
-- sur blocked_users. Mais ce sous-select s'exécute avec les droits de
-- l'EXPÉDITEUR, et la RLS de blocked_users ne laisse voir que les blocages
-- qu'on a soi-même créés. Résultat : quand Alice bloque Bob, Bob ne "voit"
-- pas la ligne (blocker = Alice) et peut continuer à lui écrire — le cas même
-- que 043 voulait empêcher. Reproduit par supabase/tests/blocking.test.ts.
--
-- Correctif : une fonction security definer qui lit blocked_users sans RLS,
-- et ne renvoie qu'un booléen (aucune fuite de la liste des blocages).
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.blocked_users
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

drop policy if exists "On ne peut envoyer qu'en son propre nom" on public.messages;
create policy "On ne peut envoyer qu'en son propre nom"
  on public.messages for insert to authenticated
  with check (
    auth.uid() = sender_id
    and not public.is_user_banned(auth.uid())
    and not public.is_blocked_between(sender_id, receiver_id)
  );
