-- Preview of a shared outing for someone without an account (/activities/:id).
--
-- What and when only: title, category, date, time, zone, number of people.
-- Never who organises or comes, the description or the meeting place (the
-- organiser chooses what to add in the message they share). The outings table
-- itself stays closed to visitors.
--
-- Nothing for an outing organised by a minor (or someone whose age is unknown),
-- by a banned member, or already past.

create or replace function public.public_outing(outing_id uuid)
returns table (
  title text, category text, activity_date date, activity_time text, min_age integer,
  zone_name text, zone_slug text, participant_count integer, max_participants integer
)
language sql
stable
security definer set search_path = public
as $$
  select a.title, a.category, a.activity_date, a.activity_time, a.min_age,
         z.name, z.slug,
         (select count(*)::integer from public.activity_participants ap where ap.activity_id = a.id),
         a.max_participants
  from public.activities a
  join public.profiles p on p.user_id = a.author_id
  join public.zones z on z.id = a.zone_id
  where a.id = outing_id
    and p.age >= 18
    and not p.is_banned
    and (a.activity_date is null or a.activity_date >= current_date);
$$;

revoke all on function public.public_outing(uuid) from public;
grant execute on function public.public_outing(uuid) to anon, authenticated;
