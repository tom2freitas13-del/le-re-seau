import { supabase } from '@/integrations/supabase/client';

export const MAX_PHOTO_SIZE_MB = 5;

// Le format réellement produit par MediaRecorder dépend de l'appareil
// (webm/opus sur desktop et Android, mp4/aac sur iOS Safari) — on ne peut
// pas le figer, sous peine d'uploader un fichier dont l'extension/Content-Type
// mentent sur son contenu réel et cassent la lecture côté récepteur.
export function pickAudioMimeType(): string | undefined {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
}

function audioExtension(mimeType: string): string {
  return mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
}

// Random: an address must not be guessable from who sent it and when.
function filePath(userId: string, extension: string): string {
  const safe = extension.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  return `${userId}/${Date.now()}-${crypto.randomUUID()}.${safe}`;
}

// The address returned identifies the file. For conversations it does not give
// access to it (see lib/attachmentUrl).
export async function uploadVoiceMessage(bucket: string, userId: string, blob: Blob, mimeType: string): Promise<string | null> {
  const path = filePath(userId, audioExtension(mimeType));
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: mimeType });
  if (error) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function uploadPhoto(bucket: string, userId: string, file: File): Promise<string | null> {
  const path = filePath(userId, file.name.split('.').pop() ?? '');
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type });
  if (error) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
