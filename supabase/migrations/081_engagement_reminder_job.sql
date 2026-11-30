-- Tâche planifiée `engagement-reminder-job` : elle existait en production
-- mais n'était déclarée dans aucune migration. Elle appelait l'Edge Function
-- send-engagement-reminder avec la clé PUBLIQUE du site en guise
-- d'authentification — la même clé que n'importe quel visiteur possède, donc
-- n'importe qui pouvait déclencher la relance de tous les abonnés.
--
-- La fonction exige désormais le secret partagé (WEBHOOK_SECRET), lu ici dans
-- Vault comme pour les autres appels (send-push), au lieu d'une clé écrite en
-- clair dans la commande de la tâche.
create or replace function public.trigger_engagement_reminder()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  shared_secret text;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  perform net.http_post(
    url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-engagement-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
    body := '{}'::jsonb
  );
end;
$$;

revoke execute on function public.trigger_engagement_reminder() from public, anon, authenticated;

-- Once a day instead of three times (17:00 UTC). cron.schedule replaces the
-- existing job of the same name.
select cron.schedule('engagement-reminder-job', '0 17 * * *', $$select public.trigger_engagement_reminder();$$);
