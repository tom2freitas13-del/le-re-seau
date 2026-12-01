-- ============================================================================
-- Groups are by invitation
-- ============================================================================
-- Until now any member could join any group and read its messages, including
-- the group of an activity they had not joined (skipping its minimum age).
--   * a group: its creator adds people;
--   * the group of an activity: only by joining the activity (trigger of 013);
--   * a group and its member list are only visible from inside.
-- Current members keep their access.

-- Bypasses RLS so that the policies below do not call themselves. Answers for
-- the caller only.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.chat_group_members m where m.group_id = gid and m.user_id = auth.uid()
  );
$$;

revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Joining
-- ----------------------------------------------------------------------------
drop policy if exists "On peut rejoindre un groupe en son propre nom" on public.chat_group_members;

drop policy if exists "Le créateur du groupe peut y ajouter des membres" on public.chat_group_members;
create policy "Le créateur du groupe peut y ajouter des membres"
  on public.chat_group_members for insert to authenticated
  with check (
    exists (select 1 from public.chat_groups g where g.id = group_id and g.created_by = auth.uid())
    and not exists (select 1 from public.activities a where a.group_id = chat_group_members.group_id)
  );

-- Like for minors (086): the row is skipped, so that the others are still added.
create or replace function public.skip_blocked_group_invites()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and new.user_id <> auth.uid() and public.is_blocked_between(auth.uid(), new.user_id) then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function public.skip_blocked_group_invites() from public, anon, authenticated;

drop trigger if exists skip_blocked_group_invites on public.chat_group_members;
create trigger skip_blocked_group_invites
  before insert on public.chat_group_members
  for each row execute procedure public.skip_blocked_group_invites();

-- ----------------------------------------------------------------------------
-- Visibility
-- ----------------------------------------------------------------------------
drop policy if exists "Les groupes sont visibles par tous les connectés" on public.chat_groups;
drop policy if exists "Un groupe est visible de ses membres" on public.chat_groups;
create policy "Un groupe est visible de ses membres"
  on public.chat_groups for select to authenticated
  using (created_by = auth.uid() or public.is_group_member(id));

drop policy if exists "Les membres d'un groupe sont visibles par tous les connectés" on public.chat_group_members;
drop policy if exists "Les membres d'un groupe sont visibles de ses membres" on public.chat_group_members;
create policy "Les membres d'un groupe sont visibles de ses membres"
  on public.chat_group_members for select to authenticated
  using (user_id = auth.uid() or public.is_group_member(group_id));
