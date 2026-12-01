-- Regression fix (introduced by 076). The frontend deployed before zones only
-- sends `city`. Once a member had a commune_code, changing or clearing `city`
-- alone kept the old commune_code, so the trigger restored the old village
-- while the app reported success. See supabase/tests/legacy-city.test.ts.
--
-- When `city` changes but `commune_code` does not, the update comes from that
-- frontend: forget the old commune and resolve it again from the name.
-- Standalone: does not depend on 080-082.
create or replace function public.profiles_sync_location()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  zc public.zone_communes%rowtype;
  force_recompute boolean := coalesce(current_setting('app.recompute_location', true), '') = 'on';
begin
  if tg_op = 'UPDATE'
     and not force_recompute
     and new.commune_code is not distinct from old.commune_code then
    if new.city is not distinct from old.city then
      -- Nothing geographic changed: ignore direct edits of derived fields.
      new.commune_name := old.commune_name;
      new.department_code := old.department_code;
      new.latitude := old.latitude;
      new.longitude := old.longitude;
      new.zone_id := old.zone_id;
      return new;
    end if;
    new.commune_code := null;
  end if;

  if new.commune_code is null and new.city is not null then
    select commune_code into new.commune_code from public.zone_communes where name = new.city limit 1;
  end if;

  if new.commune_code is null then
    new.commune_name := null;
    new.department_code := null;
    new.latitude := null;
    new.longitude := null;
    new.zone_id := null;
    return new;
  end if;

  select * into zc from public.zone_communes where commune_code = new.commune_code;
  if found then
    new.commune_name := zc.name;
    new.department_code := zc.department_code;
    new.latitude := zc.latitude;
    new.longitude := zc.longitude;
    new.zone_id := zc.zone_id;
  else
    if new.commune_name is null or new.department_code is null
       or new.latitude is null or new.longitude is null then
      raise exception 'Commune incomplète : nom, département et coordonnées sont requis'
        using errcode = 'check_violation';
    end if;
    new.zone_id := null;
  end if;

  new.city := new.commune_name;
  return new;
end;
$$;
