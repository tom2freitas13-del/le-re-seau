import { supabase } from '@/integrations/supabase/client';
import { PHOTO_SIDE, preparePhoto } from '@/lib/photos';

export { MAX_PHOTO_SIZE_MB } from '@/lib/photos';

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
  // Without ";codecs=…": the type alone is what the buckets accept.
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: mimeType.split(';')[0] });
  if (error) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// Reduced, and without the GPS position written by the camera (lib/photos).
export async function uploadPhoto(bucket: string, userId: string, file: File, maxSide: number = PHOTO_SIDE.photo): Promise<string | null> {
  const photo = await preparePhoto(file, maxSide);
  if (!photo) return null;
  const path = filePath(userId, photo.type === 'image/webp' ? 'webp' : 'jpg');
  const { error } = await supabase.storage.from(bucket).upload(path, photo, { contentType: photo.type });
  if (error) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
