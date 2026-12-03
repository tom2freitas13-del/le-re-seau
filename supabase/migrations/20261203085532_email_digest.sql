-- Weekly summary by email (sent through Brevo by the send-email-digest function).
--
-- Opt-in only: a member gets it once they asked for it in the settings, and
-- stops it there or with the link of each email (a random token, no sign-in).
-- Sent on Friday mornings, at most once a week, only when the zone of the
-- member has something coming: outings and local events of the next two weeks,
-- newcomers of the week. Outings a minor cannot join are left out for them.
-- The list of recipients (with their email address) never leaves the server.

create table if not exists public.email_digest_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

alter table public.email_digest_subscriptions enable row level security;

drop policy if exists "Chacun voit son abonnement au résumé" on public.email_digest_subscriptions;
create policy "Chacun voit son abonnement au résumé"
  on public.email_digest_subscriptions for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Chacun s'abonne au résumé" on public.email_digest_subscriptions;
create policy "Chacun s'abonne au résumé"
  on public.email_digest_subscriptions for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Chacun se désabonne du résumé" on public.email_digest_subscriptions;
create policy "Chacun se désabonne du résumé"
  on public.email_digest_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- Members only subscribe or unsubscribe; the token and the sending date are the server's.
revoke all on public.email_digest_subscriptions from anon;
revoke update on public.email_digest_subscriptions from authenticated;

-- The link of the email: no account needed, the token is the proof.
create or replace function public.unsubscribe_email_digest(unsubscribe_token uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.email_digest_subscriptions where token = unsubscribe_token;
  return found;
end;
$$;

revoke all on function public.unsubscribe_email_digest(uuid) from public;
grant execute on function public.unsubscribe_email_digest(uuid) to anon, authenticated;

-- What to send this week, to whom (for the send-email-digest function only).
create or replace function public.email_digest_batch(max_rows integer default 250)
returns table (
  user_id uuid, email text, name text, language text, zone_name text, token uuid,
  new_members integer, outings jsonb, events jsonb
)
language sql
stable
security definer set search_path = public
as $$
  with recipients as (
    select s.user_id, s.token, u.email, p.name, coalesce(p.language, 'fr') as language, p.age,
           public.effective_zone_id(s.user_id) as zone_id
    from public.email_digest_subscriptions s
    join public.profiles p on p.user_id = s.user_id
    join auth.users u on u.id = s.user_id
    where not p.is_banned
      and u.email is not null
      and (s.last_sent_at is null or s.last_sent_at < now() - interval '6 days')
  ), content as (
    select r.*, z.name as zone_name,
      (select count(*)::integer from public.profiles n
        where n.created_at >= now() - interval '7 days' and not n.is_banned and n.user_id <> r.user_id
          and public.effective_zone_id(n.user_id) = r.zone_id) as new_members,
      coalesce((select jsonb_agg(o order by o.date, o.title) from (
        select a.id, a.title, a.activity_date as date, a.activity_time as time
        from public.activities a
        join public.profiles ap on ap.user_id = a.author_id
        where a.zone_id = r.zone_id and not ap.is_banned
          and a.activity_date between current_date and current_date + 14
          and (a.min_age is null or r.age is null or r.age >= a.min_age)
        order by a.activity_date, a.title
        limit 5) o), '[]'::jsonb) as outings,
      coalesce((select jsonb_agg(e order by e.starts_on, e.title) from (
        select le.title, le.starts_on, le.ends_on, le.place
        from public.local_events le
        where le.zone_id = r.zone_id
          and le.starts_on <= current_date + 14 and coalesce(le.ends_on, le.starts_on) >= current_date
        order by le.starts_on, le.title
        limit 5) e), '[]'::jsonb) as events
    from recipients r
    join public.zones z on z.id = r.zone_id
  )
  select c.user_id, c.email, c.name, c.language, c.zone_name, c.token, c.new_members, c.outings, c.events
  from content c
  where jsonb_array_length(c.outings) > 0 or jsonb_array_length(c.events) > 0 or c.new_members > 0
  order by c.user_id
  limit greatest(1, least(max_rows, 300));
$$;

create or replace function public.mark_email_digest_sent(recipients uuid[])
returns void
language sql
security definer set search_path = public
as $$
  update public.email_digest_subscriptions set last_sent_at = now() where user_id = any(recipients);
$$;

revoke all on function public.email_digest_batch(integer) from public, anon, authenticated;
revoke all on function public.mark_email_digest_sent(uuid[]) from public, anon, authenticated;
grant execute on function public.email_digest_batch(integer) to service_role;
grant execute on function public.mark_email_digest_sent(uuid[]) to service_role;

-- Friday 07:30 UTC: the weekend is coming.
create or replace function public.trigger_email_digest()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  shared_secret text;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  perform net.http_post(
    url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-email-digest',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function public.trigger_email_digest() from public, anon, authenticated;

select cron.schedule('email-digest-weekly', '30 7 * * 5', $$select public.trigger_email_digest();$$);

-- /unsubscribe is a page of the app: never a zone address.
alter table public.zones drop constraint if exists zones_slug_not_reserved;
alter table public.zones add constraint zones_slug_not_reserved check (slug not in (
  'about', 'activities', 'admin', 'api', 'assets', 'auth', 'become-moderator', 'chat', 'community-rules', 'decisions',
  'discussions', 'groups', 'images', 'index', 'jobs', 'legal-notice', 'manifest', 'map', 'notifications', 'privacy',
  'profile', 'reset-password', 'robots', 'settings', 'sitemap', 'social', 'sw', 'terms', 'unsubscribe', 'welcome'
));
