-- The privacy policy states the moderation access log is kept for at most 12
-- months, but nothing purged it.
create or replace function public.purge_moderation_access_log()
returns void
language sql
security definer set search_path = public
as $$
  delete from public.moderation_access_log where created_at < now() - interval '12 months';
$$;

revoke execute on function public.purge_moderation_access_log() from public, anon, authenticated;

select cron.schedule('purge-moderation-log-daily', '15 3 * * *', $$select public.purge_moderation_access_log();$$);
