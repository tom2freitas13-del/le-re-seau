-- ============================================================================
-- Protection of minors (declared age 15 to 17)
-- ============================================================================
--   1. their profile shows neither social networks nor the drinks interest;
--   2. the declared age cannot be changed to get around these rules;
--   3. an adult cannot write to them first, unless close in age (3 years).
-- Enforced here rather than in the app, so that calling the API changes nothing.
-- Limits: the age is self-declared, and a member who never declared one is not
-- recognised as a minor.

alter table public.profiles add column if not exists age_changed_at timestamptz;

comment on column public.profiles.age_changed_at is
  'Last change of an already declared age. Set by protect_minors(), never by the member.';

-- ----------------------------------------------------------------------------
-- 1 and 2. Profile
-- ----------------------------------------------------------------------------
create or replace function public.protect_minors()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.age_changed_at := null;
  elsif auth.uid() is not null and not public.is_admin_user(auth.uid()) then
    new.age_changed_at := old.age_changed_at;
    -- The first declaration is free; after that, crossing 18 either way is not.
    if old.age is not null and new.age is distinct from old.age then
      if new.age is null
         or (old.age >= 18 and new.age < 18)
         or (old.age < 18 and new.age > old.age + 1)
         or (old.age < 18 and new.age > old.age and old.age_changed_at > now() - interval '11 months') then
        raise exception 'Pour protéger les mineurs, ce changement d''âge n''est pas possible. En cas d''erreur, écris-nous.'
          using errcode = 'AG001';
      end if;
      new.age_changed_at := now();
    end if;
  end if;

  if new.age < 18 then
    new.instagram := null;
    new.linkedin := null;
    new.interests := array_remove(new.interests, 'apéro');
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_minors() from public, anon, authenticated;

drop trigger if exists protect_minors on public.profiles;
create trigger protect_minors
  before insert or update on public.profiles
  for each row execute procedure public.protect_minors();

-- Existing profiles: the trigger does the cleaning.
update public.profiles set age = age
where age < 18
  and (instagram is not null or linkedin is not null or 'apéro' = any(interests));

-- ----------------------------------------------------------------------------
-- 3. Private messages
-- ----------------------------------------------------------------------------
-- Can the caller write to this member? Says nothing more than the ages, which
-- members already see on profiles.
create or replace function public.can_message(receiver uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case
    when coalesce(them.age, 18) >= 18 then true
    -- null when the caller's age is unknown: treated as an adult.
    when me.age - them.age <= 3 then true
    else exists (select 1 from public.messages m where m.sender_id = receiver and m.receiver_id = auth.uid())
  end
  from (select (select p.age from public.profiles p where p.user_id = receiver) as age) them,
       (select (select p.age from public.profiles p where p.user_id = auth.uid()) as age) me;
$$;

revoke execute on function public.can_message(uuid) from public, anon;
grant execute on function public.can_message(uuid) to authenticated;

drop policy if exists "On ne peut envoyer qu'en son propre nom" on public.messages;
create policy "On ne peut envoyer qu'en son propre nom"
  on public.messages for insert to authenticated
  with check (
    auth.uid() = sender_id
    and not public.is_user_banned(auth.uid())
    and not public.is_blocked_between(sender_id, receiver_id)
    and public.can_message(receiver_id)
  );

-- Adding someone to a group one creates would be a way around. The row is
-- skipped rather than refused, so that the other people are still added.
create or replace function public.protect_minors_in_groups()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and new.user_id <> auth.uid() and not public.can_message(new.user_id) then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_minors_in_groups() from public, anon, authenticated;

drop trigger if exists protect_minors_in_groups on public.chat_group_members;
create trigger protect_minors_in_groups
  before insert on public.chat_group_members
  for each row execute procedure public.protect_minors_in_groups();
