-- ============================================================================
-- Recruiting zone moderators
-- ============================================================================
-- Adults only. Admins see the application with what they need to decide, name
-- the moderator or decline, and the person is told.

create table if not exists public.moderator_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Zone of the applicant's commune, open or not; null when there is none yet.
  zone_id uuid references public.zones(id) on delete set null,
  motivation text not null check (char_length(btrim(motivation)) between 30 and 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  answer text check (answer is null or char_length(answer) <= 1000),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz
);

create unique index if not exists moderator_applications_one_pending on public.moderator_applications (user_id) where status = 'pending';
create index if not exists idx_moderator_applications_user on public.moderator_applications (user_id, created_at desc);

-- Read and written through the functions below only.
alter table public.moderator_applications enable row level security;
revoke insert, update, delete, truncate on public.moderator_applications from anon, authenticated;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('new_message', 'new_group_message', 'new_post', 'post_liked', 'post_commented',
                  'report_resolved', 'activity_joined', 'moderation_decision', 'moderation_appeal', 'zone_opened',
                  'moderator_application', 'moderator_answer'));

-- ----------------------------------------------------------------------------
-- 1. Adults only, however they are named
-- ----------------------------------------------------------------------------
create or replace function public.zone_moderators_adults_only()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce((select age from public.profiles where user_id = new.user_id), 0) < 18 then
    raise exception 'Un modérateur doit avoir au moins 18 ans.';
  end if;
  return new;
end;
$$;

drop trigger if exists zone_moderators_adults_only on public.zone_moderators;
create trigger zone_moderators_adults_only
  before insert on public.zone_moderators
  for each row execute procedure public.zone_moderators_adults_only();

-- ----------------------------------------------------------------------------
-- 2. Applying
-- ----------------------------------------------------------------------------
create or replace function public.apply_as_moderator(motivation text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me public.profiles;
  recipient record;
begin
  select * into me from public.profiles where user_id = auth.uid();
  if me.user_id is null or me.is_banned then
    raise exception 'Candidature impossible.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(me.age, 0) < 18 then
    raise exception 'Il faut avoir au moins 18 ans pour devenir modérateur.';
  end if;
  if exists (select 1 from public.zone_moderators where user_id = auth.uid())
     or exists (select 1 from public.moderator_applications where user_id = auth.uid() and status = 'pending') then
    raise exception 'Tu as déjà une candidature en cours, ou tu es déjà modérateur.';
  end if;
  insert into public.moderator_applications (user_id, zone_id, motivation) values (auth.uid(), me.zone_id, btrim(motivation));

  for recipient in select p.user_id, coalesce(p.language, 'fr') = 'en' as en from public.profiles p where p.is_admin and not p.is_banned loop
    insert into public.notifications (user_id, type, title, body, link)
    values (recipient.user_id, 'moderator_application',
            case when recipient.en then 'New moderator application' else 'Nouvelle candidature de modérateur' end,
            coalesce(me.name, '') || coalesce(' (' || me.commune_name || ')', ''), '/admin');
  end loop;
end;
$$;

create or replace function public.my_moderator_application()
returns table (id uuid, status text, zone_name text, motivation text, answer text, created_at timestamptz, decided_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select a.id, a.status, z.name, a.motivation, a.answer, a.created_at, a.decided_at
  from public.moderator_applications a
  left join public.zones z on z.id = a.zone_id
  where a.user_id = auth.uid()
  order by a.created_at desc
  limit 1;
$$;

create or replace function public.withdraw_moderator_application()
returns void
language sql
security definer set search_path = public
as $$
  update public.moderator_applications set status = 'withdrawn', decided_at = now()
   where user_id = auth.uid() and status = 'pending';
$$;

-- ----------------------------------------------------------------------------
-- 3. Deciding
-- ----------------------------------------------------------------------------
create or replace function public.admin_moderator_applications()
returns table (
  id uuid, user_id uuid, user_name text, age int, commune_name text, department_code text,
  zone_id uuid, zone_name text, motivation text, created_at timestamptz, member_since timestamptz, decisions int
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select a.id, a.user_id, p.name, p.age::int, p.commune_name, p.department_code, a.zone_id, z.name, a.motivation, a.created_at, p.created_at,
           (select count(*)::int from public.moderation_decisions d where d.user_id = a.user_id and d.appeal_status is distinct from 'overturned')
    from public.moderator_applications a
    join public.profiles p on p.user_id = a.user_id
    left join public.zones z on z.id = a.zone_id
    where a.status = 'pending'
    order by a.created_at;
end;
$$;

create or replace function public.answer_moderator_application(application uuid, accept boolean, answer text, zid uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  a public.moderator_applications;
  target_zone uuid;
  en boolean;
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.moderator_applications where id = application for update;
  if a.id is null or a.status <> 'pending' then
    raise exception 'Cette candidature n''est plus en attente.';
  end if;
  target_zone := coalesce(zid, a.zone_id);
  if accept and target_zone is null then
    raise exception 'Choisis la zone à modérer.';
  end if;
  if accept then
    insert into public.zone_moderators (zone_id, user_id, created_by) values (target_zone, a.user_id, auth.uid()) on conflict do nothing;
  end if;
  update public.moderator_applications
     set status = case when accept then 'accepted' else 'declined' end, zone_id = target_zone,
         answer = nullif(btrim(answer_moderator_application.answer), ''), decided_by = auth.uid(), decided_at = now()
   where id = application;

  en := coalesce((select language = 'en' from public.profiles where user_id = a.user_id), false);
  insert into public.notifications (user_id, type, title, body, link)
  values (a.user_id, 'moderator_answer',
          case when en then 'Your moderator application' else 'Ta candidature de modérateur' end,
          case when accept and en then 'Welcome to the team!' when accept then 'Bienvenue dans l''équipe !'
               when en then 'See our answer.' else 'Vois notre réponse.' end,
          '/become-moderator');
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Nobody is judge of their own case
-- ----------------------------------------------------------------------------
-- A moderator used to see the reports against them, with the name of whoever
-- reported them, and could close them.
drop policy if exists "Les modérateurs voient les signalements de leur zone" on public.reports;
create policy "Les modérateurs voient les signalements de leur zone"
  on public.reports for select to authenticated
  using (public.is_zone_moderator(auth.uid(), zone_id) and target_user_id is distinct from auth.uid());

drop policy if exists "Les modérateurs traitent les signalements de leur zone" on public.reports;
create policy "Les modérateurs traitent les signalements de leur zone"
  on public.reports for update to authenticated
  using (public.is_zone_moderator(auth.uid(), zone_id) and target_user_id is distinct from auth.uid() and reporter_id <> auth.uid())
  with check (public.is_zone_moderator(auth.uid(), zone_id));

create or replace function public.reports_not_own_case()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and old.target_user_id = auth.uid() then
    raise exception 'Ce signalement te concerne : une autre personne doit le traiter.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists reports_not_own_case on public.reports;
create trigger reports_not_own_case
  before update of status on public.reports
  for each row execute procedure public.reports_not_own_case();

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
    continue when recipient.user_id = new.target_user_id or recipient.user_id = new.reporter_id;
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

-- ----------------------------------------------------------------------------
-- 5. Retention and exposure
-- ----------------------------------------------------------------------------
create or replace function public.purge_moderator_applications()
returns void
language sql
security definer set search_path = public
as $$
  delete from public.moderator_applications where status <> 'pending' and decided_at < now() - interval '12 months';
$$;

select cron.schedule('purge-moderator-applications-daily', '25 3 * * *', $$select public.purge_moderator_applications();$$);

revoke execute on function
  public.zone_moderators_adults_only(), public.reports_not_own_case(), public.notify_admins_new_report(), public.purge_moderator_applications()
  from public, anon, authenticated;
revoke execute on function
  public.apply_as_moderator(text), public.my_moderator_application(), public.withdraw_moderator_application(),
  public.admin_moderator_applications(), public.answer_moderator_application(uuid, boolean, text, uuid)
  from public, anon;
grant execute on function
  public.apply_as_moderator(text), public.my_moderator_application(), public.withdraw_moderator_application(),
  public.admin_moderator_applications(), public.answer_moderator_application(uuid, boolean, text, uuid)
  to authenticated;
