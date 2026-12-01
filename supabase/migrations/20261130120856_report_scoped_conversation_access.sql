-- ============================================================================
-- Private content is only readable to handle a report
-- ============================================================================
-- 072 let the owner read every conversation; the privacy policy only allows it
-- to handle a report. This makes the database enforce what the policy says:
--   * a pending report by B against A (profile or message) opens the A <-> B
--     conversation, and no other conversation of A or B;
--   * a pending report on a group message opens that group;
--   * opening is logged with the report that justifies it, and nothing is
--     readable without that log entry (less than one hour old);
--   * handling the report closes the access.
-- Unchanged: admins see a message that is itself reported (072).
-- Depends on 080 (reports_guard): without it an admin could rewrite a report.

-- Finds a conversation quickly, whoever wrote first.
create index if not exists idx_messages_pair
  on public.messages (least(sender_id, receiver_id), greatest(sender_id, receiver_id), created_at desc);

alter table public.moderation_access_log
  add column if not exists report_id uuid references public.reports(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 1. Which pending report opens a conversation (internal)
-- ----------------------------------------------------------------------------
-- Based on the two people rather than on the reported message: deleting the
-- message must not protect its author. Reporting someone yourself only ever
-- opens your own conversation.
create or replace function public.open_private_report(a uuid, b uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select r.id
  from public.reports r
  where r.status = 'pending'
    and r.target_type in ('profile', 'message')
    and ((r.reporter_id = a and r.target_user_id = b) or (r.reporter_id = b and r.target_user_id = a))
  order by r.created_at
  limit 1;
$$;

-- A report made by the owner does not open the group.
create or replace function public.open_group_report(gid uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select r.id
  from public.reports r
  join public.chat_group_messages m on m.id = r.target_id
  where r.status = 'pending'
    and r.target_type = 'group_message'
    and m.group_id = gid
    and not public.is_site_owner(r.reporter_id)
  order by r.created_at
  limit 1;
$$;

revoke execute on function public.open_private_report(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.open_group_report(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Opening a conversation: refused without a report, always logged
-- ----------------------------------------------------------------------------
create or replace function public.log_moderation_access(
  p_scope text,
  p_subject_a uuid default null,
  p_subject_b uuid default null,
  p_group_id uuid default null,
  p_salon text default null
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  report uuid;
begin
  if not public.is_site_owner(auth.uid()) then
    raise exception 'Réservé au propriétaire du site';
  end if;

  -- Salons are public: logged, but no report needed.
  if p_scope <> 'salon' then
    report := case p_scope
      when 'private_conversation' then public.open_private_report(p_subject_a, p_subject_b)
      when 'group_conversation' then public.open_group_report(p_group_id)
    end;
    if report is null then
      raise exception 'Aucun signalement en cours sur cette conversation.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  insert into public.moderation_access_log (accessed_by, scope, subject_a, subject_b, group_id, salon, report_id)
  values (auth.uid(), p_scope, p_subject_a, p_subject_b, p_group_id, p_salon, report);
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Reading: pending report + access logged less than an hour ago
-- ----------------------------------------------------------------------------
-- Both answer for the caller only (auth.uid()), so they reveal nothing to
-- members, for whom they are always false.
create or replace function public.owner_reads_private(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select public.is_site_owner(auth.uid())
    and exists (
      select 1 from public.moderation_access_log l
      where l.accessed_by = auth.uid()
        and l.scope = 'private_conversation'
        and l.created_at > now() - interval '1 hour'
        and ((l.subject_a = a and l.subject_b = b) or (l.subject_a = b and l.subject_b = a))
    )
    and public.open_private_report(a, b) is not null;
$$;

create or replace function public.owner_reads_group(gid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select public.is_site_owner(auth.uid())
    and exists (
      select 1 from public.moderation_access_log l
      where l.accessed_by = auth.uid()
        and l.scope = 'group_conversation'
        and l.created_at > now() - interval '1 hour'
        and l.group_id = gid
    )
    and public.open_group_report(gid) is not null;
$$;

revoke execute on function public.owner_reads_private(uuid, uuid) from public, anon;
revoke execute on function public.owner_reads_group(uuid) from public, anon;
grant execute on function public.owner_reads_private(uuid, uuid) to authenticated;
grant execute on function public.owner_reads_group(uuid) to authenticated;

drop policy if exists "On ne voit que ses propres conversations" on public.messages;
create policy "On ne voit que ses propres conversations"
  on public.messages for select
  to authenticated
  using (
    auth.uid() = sender_id
    or auth.uid() = receiver_id
    or public.owner_reads_private(sender_id, receiver_id)
    or (
      public.is_admin_user(auth.uid())
      and exists (
        select 1 from public.reports r
        where r.target_type = 'message' and r.target_id = messages.id
      )
    )
  );

drop policy if exists "Seuls les membres voient les messages du groupe" on public.chat_group_messages;
create policy "Seuls les membres voient les messages du groupe"
  on public.chat_group_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.chat_group_members m
      where m.group_id = chat_group_messages.group_id and m.user_id = auth.uid()
    )
    or public.owner_reads_group(group_id)
    or (
      public.is_admin_user(auth.uid())
      and exists (
        select 1 from public.reports r
        where r.target_type = 'group_message' and r.target_id = chat_group_messages.id
      )
    )
  );

comment on column public.profiles.is_owner is
  'Exploitant unique du site. Distinct de is_admin : seul à pouvoir ouvrir une conversation privée, et uniquement pour traiter un signalement en cours (082). Ne doit etre true que sur une seule ligne.';

-- ----------------------------------------------------------------------------
-- 4. What the owner can open: reported conversations only, no content
-- ----------------------------------------------------------------------------
create or replace function public.owner_reported_conversations()
returns table (
  report_id uuid, scope text,
  reporter_id uuid, reporter_name text,
  reported_id uuid, reported_name text,
  group_id uuid, group_name text,
  reason text, details text, reported_at timestamptz
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_site_owner(auth.uid()) then
    raise exception 'Réservé au propriétaire du site.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select r.id,
           case when r.target_type = 'group_message' then 'group_conversation' else 'private_conversation' end,
           r.reporter_id, pr.name, r.target_user_id, pt.name, g.id, g.name,
           r.reason, r.details, r.created_at
    from public.reports r
    left join public.profiles pr on pr.user_id = r.reporter_id
    left join public.profiles pt on pt.user_id = r.target_user_id
    left join public.chat_group_messages gm on r.target_type = 'group_message' and gm.id = r.target_id
    left join public.chat_groups g on g.id = gm.group_id
    where r.status = 'pending'
      and (
        (r.target_type in ('profile', 'message') and exists (
          select 1 from public.messages m
          where least(m.sender_id, m.receiver_id) = least(r.reporter_id, r.target_user_id)
            and greatest(m.sender_id, m.receiver_id) = greatest(r.reporter_id, r.target_user_id)
        ))
        or (r.target_type = 'group_message' and g.id is not null and not public.is_site_owner(r.reporter_id))
      )
    order by r.created_at;
end;
$$;

revoke execute on function public.owner_reported_conversations() from public, anon;
grant execute on function public.owner_reported_conversations() to authenticated;
