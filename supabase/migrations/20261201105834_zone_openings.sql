-- ============================================================================
-- Opening zones: tell the members who were waiting, follow each zone
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. When a zone first opened
-- ----------------------------------------------------------------------------
alter table public.zones add column if not exists opened_at timestamptz;
update public.zones set opened_at = created_at where status = 'open' and opened_at is null;

create or replace function public.zones_stamp_opening()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.opened_at := case when tg_op = 'UPDATE' then old.opened_at end;
  if new.status = 'open' and new.opened_at is null then
    new.opened_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists zones_stamp_opening on public.zones;
create trigger zones_stamp_opening
  before insert or update on public.zones
  for each row execute procedure public.zones_stamp_opening();

-- ----------------------------------------------------------------------------
-- 2. First opening: the members waiting for it are told
-- ----------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('new_message', 'new_group_message', 'new_post', 'post_liked', 'post_commented',
                  'report_resolved', 'activity_joined', 'moderation_decision', 'moderation_appeal', 'zone_opened'));

create or replace function public.notify_zone_opened()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  recipient record;
  shared_secret text;
  heading text;
  body text;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in
    select p.user_id, coalesce(p.language, 'fr') = 'en' as en
    from public.profiles p where p.zone_id = new.id and p.is_banned = false
  loop
    heading := case when recipient.en then new.name || ' is open!' else new.name || ' est ouverte !' end;
    body := case when recipient.en then 'Your community has just opened. Come and meet your neighbours.'
                 else 'Ta communauté vient d''ouvrir. Viens rencontrer tes voisins.' end;
    insert into public.notifications (user_id, type, title, body, link)
    values (recipient.user_id, 'zone_opened', heading, body, '/social');
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object('receiver_id', recipient.user_id, 'title', heading, 'body', body, 'url', '/social')
    );
  end loop;
  return null;
end;
$$;

drop trigger if exists on_zone_opened_notify on public.zones;
create trigger on_zone_opened_notify
  after update on public.zones
  for each row when (old.opened_at is null and new.opened_at is not null)
  execute procedure public.notify_zone_opened();

revoke execute on function public.zones_stamp_opening(), public.notify_zone_opened() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Following a zone (admin screen): aggregates only
-- ----------------------------------------------------------------------------
create or replace function public.admin_zone_stats(zid uuid)
returns table (
  members int, new_30d int, active_7d int, active_30d int,
  older_members int, older_active_30d int,
  activities_30d int, upcoming_activities int, posts_30d int
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '30 days';
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select count(*)::int,
           (count(*) filter (where p.created_at >= since))::int,
           (count(*) filter (where p.last_seen >= now() - interval '7 days'))::int,
           (count(*) filter (where p.last_seen >= since))::int,
           (count(*) filter (where p.created_at < since))::int,
           (count(*) filter (where p.created_at < since and p.last_seen >= since))::int,
           (select count(*)::int from public.activities a where a.zone_id = zid and a.created_at >= since),
           (select count(*)::int from public.activities a where a.zone_id = zid and a.activity_date >= current_date),
           (select count(*)::int from public.forum_posts f where f.zone_id = zid and f.created_at >= since)
             + (select count(*)::int from public.feed_posts f where f.zone_id = zid and f.created_at >= since)
             + (select count(*)::int from public.salon_messages s where s.zone_id = zid and s.created_at >= since)
    from public.profiles p
    where p.zone_id = zid and p.is_banned = false;
end;
$$;

create or replace function public.admin_department_demand()
returns table (department_code text, member_count int, commune_count int)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select p.department_code, count(*)::int, count(distinct p.commune_code)::int
    from public.profiles p
    left join public.zones z on z.id = p.zone_id
    where p.commune_code is not null and p.is_banned = false and (z.id is null or z.status <> 'open')
    group by p.department_code
    order by count(*) desc, p.department_code;
end;
$$;

revoke execute on function public.admin_zone_stats(uuid), public.admin_department_demand() from public, anon;
grant execute on function public.admin_zone_stats(uuid), public.admin_department_demand() to authenticated;
