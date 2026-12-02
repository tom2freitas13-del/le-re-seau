-- Stays: a member says when they will be around (holidays, second home).
--
-- Others never see the dates: only who will be there at the same time, in the
-- same community, with the same rules as for writing first to someone
-- (minors and adults apart unless close in age, blocks both ways). The dates
-- live in their own table, readable by their owner only, and are erased once
-- the stay is over. A week before arrival, the member is told who will be there.

create table if not exists public.member_stays (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stay_from date not null,
  stay_to date not null,
  updated_at timestamptz not null default now(),
  constraint member_stays_valid check (stay_to >= stay_from and stay_to - stay_from <= 366)
);

alter table public.member_stays enable row level security;

drop policy if exists "Chacun gère son séjour" on public.member_stays;
create policy "Chacun gère son séjour"
  on public.member_stays for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.member_stays from anon;

-- Who will be there at the same time as uid (internal: for the reminders too).
create or replace function public.stay_companions_of(uid uuid)
returns table (user_id uuid, name text, photo_url text, age integer)
language sql
stable
security definer set search_path = public
as $$
  with mine as (
    select s.stay_from, s.stay_to, p.age, public.effective_zone_id(p.user_id) as zone_id
    from public.member_stays s
    join public.profiles p on p.user_id = s.user_id
    where s.user_id = uid and s.stay_to >= current_date and not p.is_banned
  )
  select p.user_id, p.name, p.photo_url, p.age
  from mine m
  join public.member_stays s on s.user_id <> uid and s.stay_from <= m.stay_to and s.stay_to >= m.stay_from
  join public.profiles p on p.user_id = s.user_id
  where not p.is_banned
    and public.effective_zone_id(p.user_id) = m.zone_id
    and p.age is not null and m.age is not null
    and ((p.age >= 18) = (m.age >= 18) or abs(p.age - m.age) <= 3)
    and not public.is_blocked_between(uid, p.user_id)
  order by least(s.stay_to, m.stay_to) - greatest(s.stay_from, m.stay_from) desc, p.name
  limit 50;
$$;

create or replace function public.stay_companions()
returns table (user_id uuid, name text, photo_url text, age integer)
language sql
stable
security definer set search_path = public
as $$
  select * from public.stay_companions_of(auth.uid());
$$;

revoke all on function public.stay_companions_of(uuid) from public, anon, authenticated;
revoke all on function public.stay_companions() from public, anon;
grant execute on function public.stay_companions() to authenticated;

-- Reminder a week before arrival ---------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('new_message', 'new_group_message', 'new_post', 'post_liked', 'post_commented',
                  'report_resolved', 'activity_joined', 'moderation_decision', 'moderation_appeal', 'zone_opened',
                  'moderator_application', 'moderator_answer', 'stay_soon'));

create or replace function public.send_stay_reminders()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  recipient record;
  shared_secret text;
  n integer;
  heading text;
  body text;
begin
  -- Data kept no longer than needed.
  delete from public.member_stays where stay_to < current_date - 1;

  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  for recipient in
    select s.user_id, coalesce(p.language, 'fr') = 'en' as en
    from public.member_stays s
    join public.profiles p on p.user_id = s.user_id
    where s.stay_from = current_date + 7 and not p.is_banned
  loop
    select count(*) into n from public.stay_companions_of(recipient.user_id);
    heading := case when recipient.en then 'Your stay starts in a week' else 'Ton séjour commence dans une semaine' end;
    body := case
      when recipient.en and n = 0 then 'Suggest an outing: neighbours will see it as soon as they arrive.'
      when recipient.en then n || case when n > 1 then ' members will be around at the same time as you.' else ' member will be around at the same time as you.' end
      when n = 0 then 'Propose une sortie : les voisins la verront dès leur arrivée.'
      else n || case when n > 1 then ' membres seront là en même temps que toi.' else ' membre sera là en même temps que toi.' end
    end;
    insert into public.notifications (user_id, type, title, body, link)
    values (recipient.user_id, 'stay_soon', heading, body, '/social');
    perform net.http_post(
      url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
      body := jsonb_build_object('receiver_id', recipient.user_id, 'title', heading, 'body', body, 'url', '/social')
    );
  end loop;
end;
$$;

revoke all on function public.send_stay_reminders() from public, anon, authenticated;

select cron.schedule('stay-reminders', '0 8 * * *', $$select public.send_stay_reminders();$$);
