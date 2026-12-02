// Edge Function: blanks the GPS position that cameras wrote into photos already
// stored (sent before photos were redrawn on the phone, see src/lib/photos.ts).
// Each file is rewritten at the same address, same size, same picture.
//
// Authenticated by the shared secret WEBHOOK_SECRET, deployed with
// verify_jwt = false (the secret replaces the token). Run by hand:
// {"dry_run": true} only counts. Counts only in answers and logs.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { gpsBlanked } from './exif.ts';

const BUCKETS = ['avatars', 'activity-photos', 'feed-photos', 'chat-images'];
const PAGE = 1000;

type Storage = ReturnType<ReturnType<typeof createClient>['storage']['from']>;
interface StoredFile { name: string; mimetype: string }

// Files are kept in one folder per member.
async function filesOf(bucket: Storage): Promise<StoredFile[]> {
  const list = async (folder: string) => {
    const all = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await bucket.list(folder, { limit: PAGE, offset });
      if (error) throw error;
      all.push(...data);
      if (data.length < PAGE) return all;
    }
  };
  const files: StoredFile[] = [];
  for (const entry of await list('')) {
    if (entry.id) continue; // a file at the root: none expected
    for (const file of await list(entry.name)) {
      if (file.id) files.push({ name: `${entry.name}/${file.name}`, mimetype: file.metadata?.mimetype ?? 'application/octet-stream' });
    }
  }
  return files;
}

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }

  const { dry_run = false } = await req.json().catch(() => ({}));
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const result: Record<string, { files: number; with_position: number; cleaned: number; failed: number }> = {};
  for (const id of BUCKETS) {
    const bucket = supabase.storage.from(id);
    const counts = { files: 0, with_position: 0, cleaned: 0, failed: 0 };
    result[id] = counts;
    let files: StoredFile[];
    try {
      files = await filesOf(bucket);
    } catch (e) {
      return Response.json({ error: (e as Error).message, result }, { status: 500 });
    }
    for (const file of files) {
      counts.files++;
      const { data, error } = await bucket.download(file.name);
      if (error || !data) { counts.failed++; continue; }
      const blanked = gpsBlanked(new Uint8Array(await data.arrayBuffer()));
      if (!blanked) continue;
      counts.with_position++;
      if (dry_run) continue;
      const { error: writeError } = await bucket.update(file.name, new Blob([blanked], { type: file.mimetype }), { contentType: file.mimetype, upsert: true });
      if (writeError) counts.failed++; else counts.cleaned++;
    }
  }
  console.log('strip-photo-locations', JSON.stringify({ dry_run, result }));
  return Response.json({ dry_run, result });
});
