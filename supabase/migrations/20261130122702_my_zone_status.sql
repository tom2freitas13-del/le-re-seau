-- Onboarding / waitlist banner: where the signed-in member stands.
--   zone_status: 'open', 'waitlist', or null (commune in no zone yet)
--   shown_zone_name: the zone whose content they currently see
--   waiting_count: members in the same situation (same waitlisted zone, or
--     same department when there is no zone yet), themselves included.
-- Aggregates only: no other member's data is returned.
create or replace function public.my_zone_status()
returns table (
  commune_name text, department_code text,
  zone_name text, zone_status text, shown_zone_name text, waiting_count int
)
language sql
stable
security definer set search_path = public
as $$
  select
    me.commune_name, me.department_code, z.name, z.status,
    (select s.name from public.zones s where s.id = public.effective_zone_id(me.user_id)),
    case
      when me.commune_code is null or z.status = 'open' then 0
      when z.id is not null then
        (select count(*)::int from public.profiles p where p.zone_id = z.id and p.is_banned = false)
      else
        (select count(*)::int from public.profiles p
          where p.zone_id is null and p.commune_code is not null
            and p.department_code = me.department_code and p.is_banned = false)
    end
  from public.profiles me
  left join public.zones z on z.id = me.zone_id
  where me.user_id = auth.uid();
$$;

revoke execute on function public.my_zone_status() from public, anon;
grant execute on function public.my_zone_status() to authenticated;
