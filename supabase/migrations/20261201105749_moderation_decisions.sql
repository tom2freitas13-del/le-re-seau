-- ============================================================================
-- Moderation decisions: reasons given, and a way to contest them
-- ============================================================================
-- Digital Services Act (EU 2022/2065):
--   * art. 17: whoever is restricted (content removed, account suspended,
--     warning) is told what was decided, why, and how to contest it;
--   * art. 16(5): whoever reported something is told the outcome;
--   * art. 20 (not mandatory for a small service): a decision can be contested
--     in the app, and is reviewed by another admin than the one who took it.
--
-- Enforced here and not only in the app: staff can no longer remove someone
-- else's content nor suspend an account without a recorded reason.

create table if not exists public.moderation_decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('content_removed', 'warning', 'account_suspended')),
  ground text not null check (ground in (
    'harcelement', 'contenu_inapproprie', 'illegal', 'mineurs', 'vie_privee',
    'faux_profil', 'arnaque', 'spam', 'rencontre', 'autre'
  )),
  explanation text not null check (char_length(btrim(explanation)) between 10 and 1000),
  content_type text,
  content_excerpt text,
  report_id uuid references public.reports(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references auth.users(id) on delete set null,
  appeal_text text check (appeal_text is null or char_length(btrim(appeal_text)) between 10 and 2000),
  appealed_at timestamptz,
  appeal_status text check (appeal_status in ('pending', 'upheld', 'overturned')),
  appeal_answer text check (appeal_answer is null or char_length(btrim(appeal_answer)) between 10 and 1000),
  appeal_answered_by uuid references auth.users(id) on delete set null,
  appeal_answered_at timestamptz
);

create index if not exists idx_moderation_decisions_user on public.moderation_decisions (user_id, created_at desc);
create index if not exists idx_moderation_decisions_appeals on public.moderation_decisions (appealed_at) where appeal_status = 'pending';

-- Written by the functions below only. Members read theirs through
-- my_moderation_decisions(), which does not say who decided.
alter table public.moderation_decisions enable row level security;

drop policy if exists "Les admins voient les décisions de modération" on public.moderation_decisions;
create policy "Les admins voient les décisions de modération"
  on public.moderation_decisions for select to authenticated
  using (public.is_admin_user(auth.uid()));

revoke insert, update, delete, truncate on public.moderation_decisions from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Notifications
-- ----------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('new_message', 'new_group_message', 'new_post', 'post_liked', 'post_commented',
                  'report_resolved', 'activity_joined', 'moderation_decision', 'moderation_appeal'));

create or replace function public.notify_moderation_decision()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  en boolean := coalesce((select language = 'en' from public.profiles where user_id = new.user_id), false);
  body text;
begin
  if tg_op = 'INSERT' then
    body := case new.kind
      when 'content_removed' then case when en then 'One of your posts was removed. See why, and how to contest it.' else 'Un de tes contenus a été retiré. Vois pourquoi, et comment le contester.' end
      when 'warning' then case when en then 'You received a warning. See why, and how to contest it.' else 'Tu as reçu un avertissement. Vois pourquoi, et comment le contester.' end
      else case when en then 'Your account is suspended. See why, and how to contest it.' else 'Ton compte est suspendu. Vois pourquoi, et comment le contester.' end
    end;
  elsif old.appeal_status = 'pending' and new.appeal_status in ('upheld', 'overturned') then
    body := case when en then 'Your objection was reviewed. See our answer.' else 'Ta contestation a été examinée. Vois notre réponse.' end;
  else
    return new;
  end if;

  insert into public.notifications (user_id, type, title, body, link)
  values (new.user_id, 'moderation_decision', case when en then 'Moderation decision' else 'Décision de modération' end, body, '/decisions');
  return new;
end;
$$;

drop trigger if exists on_moderation_decision_notify on public.moderation_decisions;
create trigger on_moderation_decision_notify
  after insert or update on public.moderation_decisions
  for each row execute procedure public.notify_moderation_decision();

-- Whoever reported is told the outcome (art. 16(5)), without details about the
-- other person.
create or replace function public.notify_report_resolved()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  en boolean;
  acted boolean;
begin
  if old.status = 'pending' and new.status in ('reviewed', 'dismissed') then
    en := coalesce((select language = 'en' from public.profiles where user_id = new.reporter_id), false);
    acted := exists (select 1 from public.moderation_decisions where report_id = new.id);
    insert into public.notifications (user_id, type, title, body, link)
    values (
      new.reporter_id, 'report_resolved',
      case when en then 'Report reviewed' else 'Signalement examiné' end,
      case
        when new.status = 'reviewed' and acted and en then 'Thanks for your report. Our team reviewed it and took action.'
        when new.status = 'reviewed' and acted then 'Merci pour ton signalement. Notre équipe l''a examiné et a pris une mesure.'
        when new.status = 'reviewed' and en then 'Thanks for your report. Our team reviewed and handled it.'
        when new.status = 'reviewed' then 'Merci pour ton signalement. Notre équipe l''a examiné et traité.'
        when en then 'Thanks for your report. We found no breach of our rules. If you disagree, write to us.'
        else 'Merci pour ton signalement. Nous n''avons pas constaté de manquement à nos règles. Si tu n''es pas d''accord, écris-nous.'
      end,
      '/'
    );
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Removing a content
-- ----------------------------------------------------------------------------
-- Row level security already decides who may delete what. When the person
-- deleting is not the author, this adds the reason given by moderate_remove()
-- (transaction settings, which API clients cannot set), or refuses.
create or replace function public.record_moderation_removal()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author uuid := (to_jsonb(old) ->> tg_argv[1])::uuid;
  ground text := nullif(current_setting('app.moderation_ground', true), '');
begin
  -- Own content, maintenance and account deletion (no signed-in user), and
  -- rows that disappear with their parent (depth > 1; only visible from a
  -- BEFORE trigger) are not decisions.
  if auth.uid() is null or author is null or author = auth.uid() or pg_trigger_depth() > 1 then
    return old;
  end if;
  if ground is null then
    raise exception 'Retirer le contenu d''un membre demande une décision motivée.' using errcode = 'MD001';
  end if;
  insert into public.moderation_decisions (user_id, kind, ground, explanation, content_type, content_excerpt, report_id, decided_by)
  values (author, 'content_removed', ground, current_setting('app.moderation_explanation', true), tg_argv[0],
          left(to_jsonb(old) ->> tg_argv[2], 300), nullif(current_setting('app.moderation_report', true), '')::uuid, auth.uid());
  return old;
end;
$$;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('salon_messages', 'salon_message', 'user_id', 'content'),
      ('forum_posts', 'forum_post', 'author_id', 'content'),
      ('forum_comments', 'forum_comment', 'author_id', 'content'),
      ('feed_posts', 'feed_post', 'author_id', 'caption'),
      ('feed_comments', 'feed_comment', 'author_id', 'content'),
      ('activities', 'activity', 'author_id', 'title'),
      ('job_offers', 'job_offer', 'author_id', 'title'),
      ('job_requests', 'job_request', 'author_id', 'title'),
      ('stories', 'story', 'user_id', 'text'),
      ('messages', 'message', 'sender_id', 'content'),
      ('chat_group_messages', 'group_message', 'sender_id', 'content'),
      ('poi_reviews', 'poi_review', 'user_id', 'comment'),
      ('user_reviews', 'user_review', 'reviewer_id', 'comment')
    ) as t(tbl, content_type, author_col, excerpt_col)
  loop
    execute format('drop trigger if exists record_moderation_removal on public.%I', c.tbl);
    execute format('create trigger record_moderation_removal before delete on public.%I for each row execute procedure public.record_moderation_removal(%L, %L, %L)',
                   c.tbl, c.content_type, c.author_col, c.excerpt_col);
  end loop;
end;
$$;

-- Admins could remove every kind of content but stories.
drop policy if exists "Les admins peuvent supprimer n'importe quelle story" on public.stories;
create policy "Les admins peuvent supprimer n'importe quelle story"
  on public.stories for delete to authenticated using (public.is_admin_user(auth.uid()));

create or replace function public.moderate_remove(ttype text, tid uuid, ground text, explanation text, report uuid default null)
returns void
language plpgsql
security invoker set search_path = public
as $$
declare
  n int;
begin
  if char_length(btrim(coalesce(explanation, ''))) < 10 then
    raise exception 'Explique la décision en quelques mots.' using errcode = 'check_violation';
  end if;
  perform set_config('app.moderation_ground', ground, true),
          set_config('app.moderation_explanation', btrim(explanation), true),
          set_config('app.moderation_report', coalesce(report::text, ''), true);
  case ttype
    when 'salon_message' then delete from public.salon_messages where id = tid;
    when 'forum_post'    then delete from public.forum_posts where id = tid;
    when 'forum_comment' then delete from public.forum_comments where id = tid;
    when 'feed_post'     then delete from public.feed_posts where id = tid;
    when 'feed_comment'  then delete from public.feed_comments where id = tid;
    when 'activity'      then delete from public.activities where id = tid;
    when 'job_offer'     then delete from public.job_offers where id = tid;
    when 'job_request'   then delete from public.job_requests where id = tid;
    when 'story'         then delete from public.stories where id = tid;
    when 'message'       then delete from public.messages where id = tid;
    when 'group_message' then delete from public.chat_group_messages where id = tid;
    when 'poi_review'    then delete from public.poi_reviews where id = tid;
    when 'user_review'   then delete from public.user_reviews where id = tid;
    else raise exception 'Type de contenu inconnu.';
  end case;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Contenu introuvable, ou hors de ta zone de modération.' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('app.moderation_ground', '', true);
  -- Under row level security too: only a report this person may handle.
  if report is not null then
    update public.reports set status = 'reviewed'
     where id = report and status = 'pending' and target_type = ttype and target_id = tid;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Suspending, restoring, warning
-- ----------------------------------------------------------------------------
create or replace function public.protect_ban_needs_decision()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and new.is_banned is distinct from old.is_banned
     and coalesce(current_setting('app.moderation_ban', true), '') <> 'on' then
    raise exception 'Suspendre un compte demande une décision motivée.' using errcode = 'MD001';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_ban_needs_decision on public.profiles;
create trigger protect_ban_needs_decision
  before update of is_banned on public.profiles
  for each row execute procedure public.protect_ban_needs_decision();

create or replace function public.set_member_banned(target uuid, banned boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform set_config('app.moderation_ban', 'on', true);
  update public.profiles set is_banned = banned where user_id = target;
  if not found then raise exception 'Membre introuvable.'; end if;
  perform set_config('app.moderation_ban', '', true);
end;
$$;

create or replace function public.moderate_suspend(target uuid, ground text, explanation text, report uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  if target = auth.uid() or public.is_site_owner(target) then
    raise exception 'Ce compte ne peut pas être suspendu.' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.moderation_decisions where user_id = target and kind = 'account_suspended' and lifted_at is null) then
    raise exception 'Ce compte est déjà suspendu.';
  end if;
  perform public.set_member_banned(target, true);
  insert into public.moderation_decisions (user_id, kind, ground, explanation, report_id, decided_by)
  values (target, 'account_suspended', ground, btrim(explanation), report, auth.uid());
  update public.reports set status = 'reviewed' where id = report and status = 'pending' and target_user_id = target;
end;
$$;

create or replace function public.moderate_restore(target uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  perform public.set_member_banned(target, false);
  update public.moderation_decisions set lifted_at = now(), lifted_by = auth.uid()
   where user_id = target and kind = 'account_suspended' and lifted_at is null;
end;
$$;

create or replace function public.moderate_warn(target uuid, ground text, explanation text, report uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin_user(auth.uid())
     and not exists (select 1 from public.reports r
                      where r.id = report and r.target_user_id = target and public.is_zone_moderator(auth.uid(), r.zone_id)) then
    raise exception 'Réservé à la modération.' using errcode = 'insufficient_privilege';
  end if;
  if target = auth.uid() then
    raise exception 'Impossible de s''avertir soi-même.';
  end if;
  insert into public.moderation_decisions (user_id, kind, ground, explanation, report_id, decided_by)
  values (target, 'warning', ground, btrim(explanation), report, auth.uid());
  update public.reports set status = 'reviewed' where id = report and status = 'pending' and target_user_id = target;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. What the member sees, and contesting
-- ----------------------------------------------------------------------------
create or replace function public.my_moderation_decisions()
returns table (
  id uuid, kind text, ground text, explanation text, content_type text, content_excerpt text,
  created_at timestamptz, lifted_at timestamptz,
  appeal_text text, appealed_at timestamptz, appeal_status text, appeal_answer text, appeal_answered_at timestamptz
)
language sql
stable
security definer set search_path = public
as $$
  select d.id, d.kind, d.ground, d.explanation, d.content_type, d.content_excerpt, d.created_at, d.lifted_at,
         d.appeal_text, d.appealed_at, d.appeal_status, d.appeal_answer, d.appeal_answered_at
  from public.moderation_decisions d
  where d.user_id = auth.uid()
  order by d.created_at desc;
$$;

create or replace function public.appeal_moderation_decision(decision uuid, message text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  d public.moderation_decisions;
  recipient record;
  shared_secret text;
begin
  select * into d from public.moderation_decisions where id = decision and user_id = auth.uid() for update;
  if d.id is null then
    raise exception 'Décision introuvable.' using errcode = 'insufficient_privilege';
  end if;
  if d.appealed_at is not null then
    raise exception 'Cette décision a déjà été contestée.';
  end if;
  if d.created_at < now() - interval '6 months' then
    raise exception 'Le délai de six mois pour contester est dépassé.';
  end if;
  update public.moderation_decisions
     set appeal_text = coalesce(btrim(message), ''), appealed_at = now(), appeal_status = 'pending'
   where id = decision;

  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in select p.user_id, coalesce(p.language, 'fr') = 'en' as en from public.profiles p where p.is_admin and not p.is_banned loop
    insert into public.notifications (user_id, type, title, body, link)
    values (recipient.user_id, 'moderation_appeal',
            case when recipient.en then 'Decision contested' else 'Décision contestée' end,
            case when recipient.en then 'A member contests a moderation decision.' else 'Un membre conteste une décision de modération.' end,
            '/admin');
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object('receiver_id', recipient.user_id, 'title', 'Décision contestée',
                                 'body', 'Un membre conteste une décision de modération.', 'url', '/admin')
    );
  end loop;
end;
$$;

-- Another admin than the one who decided, unless there is no other.
create or replace function public.can_answer_appeal(uid uuid, decided_by uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select public.is_admin_user(uid)
     and (decided_by is distinct from uid
          or not exists (select 1 from public.profiles p where p.is_admin and not p.is_banned and p.user_id <> uid));
$$;

create or replace function public.admin_pending_appeals()
returns table (
  id uuid, user_id uuid, user_name text, kind text, ground text, explanation text, content_type text, content_excerpt text,
  created_at timestamptz, appeal_text text, appealed_at timestamptz, decided_by_name text, can_answer boolean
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
    select d.id, d.user_id, p.name, d.kind, d.ground, d.explanation, d.content_type, d.content_excerpt,
           d.created_at, d.appeal_text, d.appealed_at, s.name, public.can_answer_appeal(auth.uid(), d.decided_by)
    from public.moderation_decisions d
    left join public.profiles p on p.user_id = d.user_id
    left join public.profiles s on s.user_id = d.decided_by
    where d.appeal_status = 'pending'
    order by d.appealed_at;
end;
$$;

create or replace function public.answer_moderation_appeal(decision uuid, overturn boolean, answer text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  d public.moderation_decisions;
begin
  if not public.is_admin_user(auth.uid()) then
    raise exception 'Réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  select * into d from public.moderation_decisions where id = decision for update;
  if d.id is null or d.appeal_status is distinct from 'pending' then
    raise exception 'Aucune contestation en attente pour cette décision.';
  end if;
  if not public.can_answer_appeal(auth.uid(), d.decided_by) then
    raise exception 'Une contestation est examinée par un autre admin que celui qui a décidé.' using errcode = 'insufficient_privilege';
  end if;
  update public.moderation_decisions
     set appeal_status = case when overturn then 'overturned' else 'upheld' end,
         appeal_answer = btrim(answer), appeal_answered_by = auth.uid(), appeal_answered_at = now()
   where id = decision;
  if overturn and d.kind = 'account_suspended' and d.lifted_at is null then
    perform public.moderate_restore(d.user_id);
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Retention (as stated in the privacy policy) and exposure
-- ----------------------------------------------------------------------------
create or replace function public.purge_moderation_decisions()
returns void
language sql
security definer set search_path = public
as $$
  delete from public.moderation_decisions
   where coalesce(appeal_status, '') <> 'pending'
     and case when kind = 'account_suspended' then lifted_at < now() - interval '12 months'
              else created_at < now() - interval '12 months' end;
$$;

select cron.schedule('purge-moderation-decisions-daily', '20 3 * * *', $$select public.purge_moderation_decisions();$$);

revoke execute on function
  public.notify_moderation_decision(), public.record_moderation_removal(), public.protect_ban_needs_decision(),
  public.set_member_banned(uuid, boolean), public.can_answer_appeal(uuid, uuid), public.purge_moderation_decisions()
  from public, anon, authenticated;

revoke execute on function
  public.moderate_remove(text, uuid, text, text, uuid), public.moderate_suspend(uuid, text, text, uuid),
  public.moderate_restore(uuid), public.moderate_warn(uuid, text, text, uuid), public.my_moderation_decisions(),
  public.appeal_moderation_decision(uuid, text), public.admin_pending_appeals(),
  public.answer_moderation_appeal(uuid, boolean, text)
  from public, anon;

grant execute on function
  public.moderate_remove(text, uuid, text, text, uuid), public.moderate_suspend(uuid, text, text, uuid),
  public.moderate_restore(uuid), public.moderate_warn(uuid, text, text, uuid), public.my_moderation_decisions(),
  public.appeal_moderation_decision(uuid, text), public.admin_pending_appeals(),
  public.answer_moderation_appeal(uuid, boolean, text)
  to authenticated;
