// Edge Function: removes the files nothing points at any more (message deleted,
// photo replaced, upload given up), once a day (migration private_attachments).
//
// Files have to be removed through the Storage API, which the database cannot
// call with enough rights. Authenticated by the shared secret WEBHOOK_SECRET,
// deployed with verify_jwt = false (the secret replaces the token).
// With {"dry_run": true}, only counts.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BATCH = 100;
const MAX_FILES = 1000;

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }

  const { dry_run = false } = await req.json().catch(() => ({}));
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data, error } = await supabase.rpc('orphan_files', { max_rows: MAX_FILES });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const byBucket = new Map<string, string[]>();
  for (const { bucket_id, name } of data as { bucket_id: string; name: string }[]) {
    byBucket.set(bucket_id, [...(byBucket.get(bucket_id) ?? []), name]);
  }

  const result: Record<string, number> = {};
  for (const [bucket, names] of byBucket) {
    result[bucket] = 0;
    for (let i = 0; i < names.length; i += BATCH) {
      const batch = names.slice(i, i + BATCH);
      if (dry_run) { result[bucket] += batch.length; continue; }
      const { data: removed, error: removeError } = await supabase.storage.from(bucket).remove(batch);
      if (removeError) return Response.json({ error: removeError.message, removed: result }, { status: 500 });
      result[bucket] += removed?.length ?? 0;
    }
  }
  // Counts only: names contain member ids.
  console.log('purge-orphan-files', JSON.stringify({ dry_run, result }));
  return Response.json({ dry_run, result });
});
