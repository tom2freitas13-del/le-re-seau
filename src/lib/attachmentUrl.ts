import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

// Photos and voice messages are in private buckets (migration
// private_attachments): the address stored with a message only identifies the
// file. Reading it takes a temporary link, which the database only gives to
// people who can read the message.

const PRIVATE_ADDRESS = /\/storage\/v1\/object\/public\/(chat-audio|chat-images)\/([^?#]+)/;
const LINK_SECONDS = 3600;
// Asked again well before it stops working.
const REUSE_MS = 50 * 60 * 1000;

const links = new Map<string, { url: string; until: number }>();

export function privateFile(address: string): { bucket: string; path: string } | null {
  const m = PRIVATE_ADDRESS.exec(address);
  return m ? { bucket: m[1], path: decodeURIComponent(m[2]) } : null;
}

async function temporaryLink(address: string): Promise<string | null> {
  const file = privateFile(address);
  if (!file) return address;
  const known = links.get(address);
  if (known && known.until > Date.now()) return known.url;
  const { data, error } = await supabase.storage.from(file.bucket).createSignedUrl(file.path, LINK_SECONDS);
  if (error || !data?.signedUrl) return null;
  links.set(address, { url: data.signedUrl, until: Date.now() + REUSE_MS });
  return data.signedUrl;
}

/** Undefined while loading, null when the file cannot be read. */
export function useAttachmentUrl(address: string | null | undefined): string | null | undefined {
  const [state, setState] = useState<{ address: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    temporaryLink(address).then(url => { if (!cancelled) setState({ address, url }); });
    return () => { cancelled = true; };
  }, [address]);

  if (!address) return null;
  return state?.address === address ? state.url : undefined;
}
