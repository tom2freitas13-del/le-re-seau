-- Each bucket accepts only the kinds of files the app sends to it. Photos are
-- now redrawn on the phone before they are sent (WebP, or JPEG where a browser
-- cannot write WebP); PNG stays accepted for apps not yet reloaded.
-- Voice messages: the type given by the recorder, with or without its codec,
-- since apps not yet reloaded still send "audio/webm;codecs=opus".
-- Files already stored are not affected.

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'],
       file_size_limit = 5 * 1024 * 1024
 where id in ('avatars', 'activity-photos', 'feed-photos', 'chat-images');

update storage.buckets
   set allowed_mime_types = array['audio/webm', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/mpeg'],
       file_size_limit = 10 * 1024 * 1024
 where id = 'chat-audio';
