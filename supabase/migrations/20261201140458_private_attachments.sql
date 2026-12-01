-- ============================================================================
-- Files are as private as what they come with
-- ============================================================================
-- Photos and voice messages of conversations were in public buckets, and every
-- bucket could be listed without an account: anyone could find and download
-- them. Files also outlived the message they came with.

-- ----------------------------------------------------------------------------
-- 1. Nobody lists files they do not own
-- ----------------------------------------------------------------------------
-- Serving a file of a public bucket by its address needs no policy: these only
-- allowed listing.
drop policy if exists "Messages vocaux publics en lecture" on storage.objects;
drop policy if exists "Photos de messages publiques en lecture" on storage.objects;
drop policy if exists "Photos d'activités publiques en lecture" on storage.objects;
drop policy if exists "Photos de profil publiques en lecture" on storage.objects;
drop policy if exists "Photos du fil publiques en lecture" on storage.objects;

drop policy if exists "Chacun retrouve ses propres fichiers" on storage.objects;
create policy "Chacun retrouve ses propres fichiers"
  on storage.objects for select to authenticated
  using ((storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- 2. Conversations: private buckets, readable with the message
-- ----------------------------------------------------------------------------
update storage.buckets set public = false where id in ('chat-audio', 'chat-images');

-- Address stored with a message -> "bucket/owner/file".
create or replace function public.attachment_path(url text)
returns text
language sql
immutable
set search_path = public
as $$
  select regexp_replace(split_part(url, '?', 1), '^https?://[^/]+/storage/v1/object/public/', '');
$$;

revoke execute on function public.attachment_path(text) from public, anon;
grant execute on function public.attachment_path(text) to authenticated, service_role;

create index if not exists idx_messages_attachment on public.messages (public.attachment_path(attachment_url)) where attachment_url is not null;
create index if not exists idx_group_messages_attachment on public.chat_group_messages (public.attachment_path(attachment_url)) where attachment_url is not null;
create index if not exists idx_salon_messages_attachment on public.salon_messages (public.attachment_path(attachment_url)) where attachment_url is not null;
create index if not exists idx_forum_posts_attachment on public.forum_posts (public.attachment_path(attachment_url)) where attachment_url is not null;
create index if not exists idx_stories_image on public.stories (public.attachment_path(image_url)) where image_url is not null;

-- The subqueries run with the rights of the person asking: whoever can read the
-- message (both people, the group, the owner handling a report…) and no one else.
drop policy if exists "Les fichiers se lisent avec leur message" on storage.objects;
create policy "Les fichiers se lisent avec leur message"
  on storage.objects for select to authenticated
  using (
    bucket_id in ('chat-audio', 'chat-images') and (
      exists (select 1 from public.messages m where m.attachment_url is not null and public.attachment_path(m.attachment_url) = objects.bucket_id || '/' || objects.name)
      or exists (select 1 from public.chat_group_messages m where m.attachment_url is not null and public.attachment_path(m.attachment_url) = objects.bucket_id || '/' || objects.name)
      or exists (select 1 from public.salon_messages m where m.attachment_url is not null and public.attachment_path(m.attachment_url) = objects.bucket_id || '/' || objects.name)
      or exists (select 1 from public.forum_posts f where f.attachment_url is not null and public.attachment_path(f.attachment_url) = objects.bucket_id || '/' || objects.name)
      or exists (select 1 from public.stories s where s.image_url is not null and public.attachment_path(s.image_url) = objects.bucket_id || '/' || objects.name)
    )
  );

-- Otherwise anyone could post a message pointing at someone else's file to be
-- allowed to read it. Also refuses images hosted elsewhere, which would tell
-- their host who reads the conversation.
create or replace function public.own_attachment_only()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author text := to_jsonb(new) ->> tg_argv[0];
  url text := to_jsonb(new) ->> tg_argv[1];
begin
  if url is not null
     and url !~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/(chat-audio|chat-images)/' || author || '/[^/?#]+$') then
    raise exception 'Ce fichier ne peut pas être joint.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('messages', 'sender_id', 'attachment_url'),
      ('chat_group_messages', 'sender_id', 'attachment_url'),
      ('salon_messages', 'user_id', 'attachment_url'),
      ('forum_posts', 'author_id', 'attachment_url'),
      ('stories', 'user_id', 'image_url')
    ) as t(tbl, author_col, url_col)
  loop
    execute format('drop trigger if exists own_attachment_only on public.%I', c.tbl);
    execute format('create trigger own_attachment_only before insert or update of %I on public.%I for each row execute procedure public.own_attachment_only(%L, %L)',
                   c.url_col, c.tbl, c.author_col, c.url_col);
  end loop;
end;
$$;

revoke execute on function public.own_attachment_only() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Files left behind
-- ----------------------------------------------------------------------------
-- Files nothing points at any more (message deleted, photo replaced, upload
-- given up), a day after they were sent. Removed by the Edge Function
-- purge-orphan-files: files have to go through the Storage API.
create or replace function public.orphan_files(max_rows int)
returns table (bucket_id text, name text)
language sql
stable
security definer set search_path = public
as $$
  with used as (
    select public.attachment_path(u) as path
    from (
      select photo_url as u from public.profiles
      union all select photo_url from public.feed_posts
      union all select photo_url from public.activities
      union all select image_url from public.stories
      union all select image_url from public.points_of_interest
      union all select attachment_url from public.messages
      union all select attachment_url from public.chat_group_messages
      union all select attachment_url from public.salon_messages
      union all select attachment_url from public.forum_posts
    ) urls
    where u is not null
  )
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id in ('avatars', 'activity-photos', 'feed-photos', 'chat-audio', 'chat-images')
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from used where used.path = o.bucket_id || '/' || o.name)
  order by o.created_at
  limit greatest(1, least(max_rows, 1000));
$$;

revoke execute on function public.orphan_files(int) from public, anon, authenticated;
grant execute on function public.orphan_files(int) to service_role;

create or replace function public.trigger_purge_orphan_files()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  shared_secret text;
begin
  select decrypted_secret into shared_secret from vault.decrypted_secrets where name = 'webhook_secret';
  perform net.http_post(
    url := 'https://bsfrshupdimoumvqyamx.supabase.co/functions/v1/purge-orphan-files',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', shared_secret),
    body := '{}'::jsonb
  );
end;
$$;

revoke execute on function public.trigger_purge_orphan_files() from public, anon, authenticated;

select cron.schedule('purge-orphan-files-daily', '35 3 * * *', $$select public.trigger_purge_orphan_files();$$);

-- ----------------------------------------------------------------------------
-- 4. Scores (member ids and points) were readable without an account
-- ----------------------------------------------------------------------------
revoke all on public.user_points_summary from anon;
