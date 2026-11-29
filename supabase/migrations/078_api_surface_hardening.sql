-- Durcissement signalé par l'audit de sécurité Supabase (Advisors) :
--
-- 1. Les fonctions planifiées (pg_cron) étaient exposées par l'API
--    (/rest/v1/rpc/<nom>) à TOUT LE MONDE, même sans compte : Supabase donne
--    par défaut le droit EXECUTE à anon et authenticated sur les fonctions du
--    schéma public. N'importe qui pouvait par exemple appeler
--    send_weekly_digest en boucle et inonder tous les membres de
--    notifications push. pg_cron les exécute en tant que propriétaire de la
--    base : retirer ce droit ne change rien pour lui.
--
-- 2. Les fonctions de trigger sont retirées de l'API pour la même raison de
--    principe (elles ne peuvent de toute façon pas être appelées hors d'un
--    trigger). Le droit EXECUTE n'est vérifié qu'à la création d'un trigger,
--    pas à son déclenchement : les triggers continuent de fonctionner pour
--    tout le monde (voir supabase/tests/hardening.test.ts).
--
-- 3. search_path figé sur les fonctions de garde (lint
--    function_search_path_mutable) : sans ça, une fonction pourrait résoudre
--    un objet homonyme placé dans un autre schéma.

revoke execute on function public.send_weekly_digest() from public, anon, authenticated;
revoke execute on function public.send_activity_reminders() from public, anon, authenticated;
revoke execute on function public.send_profile_completion_nudges() from public, anon, authenticated;
revoke execute on function public.expire_old_job_ads() from public, anon, authenticated;
revoke execute on function public.delete_expired_stories() from public, anon, authenticated;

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

alter function public.messages_lock_immutable_fields() set search_path = public;
alter function public.protect_profile_privileged_columns() set search_path = public;
alter function public.protect_profile_privileged_columns_on_insert() set search_path = public;
