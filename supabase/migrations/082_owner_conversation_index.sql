-- Liste des conversations privées pour le panneau « Conversations » du
-- propriétaire (072). Avant : l'appli téléchargeait les 3 000 derniers
-- messages privés du site dans le navigateur pour reconstituer la liste —
-- lourd, et toute conversation plus ancienne devenait introuvable.
-- Désormais calculée en base : une ligne par paire de membres, recherche par
-- nom et pagination par date du dernier message.

-- Index pour retrouver vite les messages d'une paire (dans les deux sens).
create index if not exists idx_messages_pair
  on public.messages (least(sender_id, receiver_id), greatest(sender_id, receiver_id), created_at desc);

create or replace function public.owner_conversation_index(
  search text default null,
  max_rows int default 50,
  before timestamptz default null
)
returns table (
  user_a uuid, user_b uuid, name_a text, name_b text,
  last_content text, last_attachment_type text, last_at timestamptz, message_count int
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  pattern text := case when coalesce(trim(search), '') = '' then null
                       else '%' || replace(replace(replace(trim(search), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
begin
  if not public.is_site_owner(auth.uid()) then
    raise exception 'Réservé au propriétaire du site.' using errcode = 'insufficient_privilege';
  end if;

  return query
    with pairs as (
      select least(m.sender_id, m.receiver_id) as a,
             greatest(m.sender_id, m.receiver_id) as b,
             count(*)::int as n,
             max(m.created_at) as last_at
      from public.messages m
      group by 1, 2
    ), page as (
      select p.a, p.b, p.n, p.last_at, pa.name as na, pb.name as nb
      from pairs p
      left join public.profiles pa on pa.user_id = p.a
      left join public.profiles pb on pb.user_id = p.b
      where (before is null or p.last_at < before)
        and (pattern is null or pa.name ilike pattern or pb.name ilike pattern)
      order by p.last_at desc
      limit greatest(1, least(max_rows, 200))
    )
    select pg.a, pg.b, pg.na, pg.nb, lm.content, lm.attachment_type, pg.last_at, pg.n
    from page pg
    cross join lateral (
      select m.content, m.attachment_type
      from public.messages m
      where least(m.sender_id, m.receiver_id) = pg.a
        and greatest(m.sender_id, m.receiver_id) = pg.b
      order by m.created_at desc
      limit 1
    ) lm
    order by pg.last_at desc;
end;
$$;

revoke execute on function public.owner_conversation_index(text, int, timestamptz) from public, anon;
grant execute on function public.owner_conversation_index(text, int, timestamptz) to authenticated;
