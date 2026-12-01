import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff } from 'lucide-react';
import ImageLightbox from '@/components/ImageLightbox';
import { useAttachmentUrl } from '@/lib/attachmentUrl';
import { cn } from '@/lib/utils';

function Unavailable() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2 px-3 py-2 text-xs opacity-80" style={{ fontFamily: 'Jost, sans-serif' }}>
      <ImageOff className="h-4 w-4" aria-hidden="true" /> {t('common.fileUnavailable')}
    </span>
  );
}

/** Photo sent with a message, a forum post or a story. */
export function AttachmentImage({ address, alt, className }: { address: string; alt: string; className?: string }) {
  const url = useAttachmentUrl(address);
  if (url === null) return <Unavailable />;
  // Same footprint while its link is being prepared.
  if (url === undefined) return <span className={cn('block h-40 w-56 max-w-full animate-pulse bg-muted motion-reduce:animate-none', className)} aria-hidden="true" />;
  return <img src={url} alt={alt} className={className} />;
}

/** The same photo, opening full size in a new tab. */
export function AttachmentImageLink({ address, alt, imageClassName, ...link }: { address: string; alt: string; imageClassName?: string } & Omit<ComponentProps<'a'>, 'href'>) {
  const url = useAttachmentUrl(address);
  return (
    <a {...link} href={url ?? undefined} target="_blank" rel="noopener noreferrer">
      <AttachmentImage address={address} alt={alt} className={imageClassName} />
    </a>
  );
}

/** The same photo, full size over the page. */
export function AttachmentLightbox({ address, alt, onClose }: { address: string; alt: string; onClose: () => void }) {
  const url = useAttachmentUrl(address);
  return url ? <ImageLightbox src={url} alt={alt} onClose={onClose} /> : null;
}

/** Voice message. */
export function AttachmentAudio({ address, className }: { address: string; className?: string }) {
  const url = useAttachmentUrl(address);
  if (url === null) return <Unavailable />;
  return <audio controls preload="none" src={url} className={className} />;
}
