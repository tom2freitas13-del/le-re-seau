import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import { privateFile } from '@/lib/attachmentUrl';
import { AttachmentAudio, AttachmentImage, AttachmentImageLink } from './Attachment';

const sign = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: (bucket: string) => ({ createSignedUrl: (path: string, s: number) => sign(bucket, path, s) }) } },
}));

const address = (name: string, bucket = 'chat-images') => `https://p.supabase.co/storage/v1/object/public/${bucket}/uid/${name}`;

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sign.mockReset();
  sign.mockImplementation((bucket: string, path: string) => Promise.resolve({ data: { signedUrl: `https://signed/${bucket}/${path}` }, error: null }));
});

describe('attachments', () => {
  it('are shown through a temporary link, never through their address', async () => {
    render(<AttachmentImage address={address('1.jpg')} alt="Photo" />);
    expect(await screen.findByRole('img', { name: 'Photo' })).toHaveAttribute('src', 'https://signed/chat-images/uid/1.jpg');
    expect(sign).toHaveBeenCalledWith('chat-images', 'uid/1.jpg', 3600);
  });

  it('ask for one link, even when shown twice', async () => {
    const { container } = render(<><AttachmentAudio address={address('2.webm', 'chat-audio')} /></>);
    await waitFor(() => expect(container.querySelector('audio')).toHaveAttribute('src', 'https://signed/chat-audio/uid/2.webm'));
    render(<AttachmentAudio address={address('2.webm', 'chat-audio')} />);
    await waitFor(() => expect(document.querySelectorAll('audio[src]')).toHaveLength(2));
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it('say so when the file cannot be read', async () => {
    sign.mockResolvedValue({ data: null, error: { message: 'not found' } });
    render(<AttachmentImage address={address('3.jpg')} alt="Photo" />);
    expect(await screen.findByText('Fichier indisponible')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('open full size with the same link', async () => {
    render(<AttachmentImageLink address={address('4.jpg')} alt="Photo" className="lien" />);
    await waitFor(() => expect(screen.getByRole('link')).toHaveAttribute('href', 'https://signed/chat-images/uid/4.jpg'));
    expect(screen.getByRole('link')).toHaveClass('lien');
  });

  it('only concerns the private buckets', () => {
    expect(privateFile(address('1.jpg'))).toEqual({ bucket: 'chat-images', path: 'uid/1.jpg' });
    expect(privateFile('https://p.supabase.co/storage/v1/object/public/avatars/uid/1.jpg')).toBeNull();
    expect(privateFile('https://lh3.googleusercontent.com/a')).toBeNull();
  });
});
