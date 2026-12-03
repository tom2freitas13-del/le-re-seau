// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { digestEmail, unsubscribeTokenOf, type DigestRecipient } from './digest';

const SITE = 'https://re-seau.fr';
const recipient = (over: Partial<DigestRecipient> = {}): DigestRecipient => ({
  user_id: 'u1', email: 'camille@example.com', name: 'Camille', language: 'fr', zone_name: 'Île de Ré',
  token: '0d6f5c1e-8b4a-4c2e-9f61-2a7b3c4d5e6f', new_members: 3,
  outings: [{ id: 'a1', title: 'Balade <à vélo>', date: '2027-07-10', time: '10h' }],
  events: [{ title: 'Marché & fête', starts_on: '2027-07-11', ends_on: null, place: 'Loix' }],
  ...over,
});

describe('the weekly email', () => {
  it('says what is coming, with links to the site', () => {
    const { subject, html, text } = digestEmail(recipient(), SITE);
    expect(subject).toBe('Cette semaine sur Le Ré-seau : 1 sortie, 1 événement');
    expect(html).toContain('Bonjour Camille');
    expect(html).toContain(`${SITE}/activities/a1`);
    expect(html).toContain('samedi 10 juillet');
    expect(text).toContain('3 nouveaux membres');
    expect(text).toContain('Marché & fête');
  });

  it('never lets a title write HTML', () => {
    const { html } = digestEmail(recipient(), SITE);
    expect(html).toContain('Balade &lt;à vélo&gt;');
    expect(html).toContain('Marché &amp; fête');
    expect(html).not.toContain('<à vélo>');
  });

  it('always carries the way out', () => {
    const { html, text, unsubscribeUrl } = digestEmail(recipient(), SITE);
    expect(unsubscribeUrl).toBe(`${SITE}/unsubscribe?token=0d6f5c1e-8b4a-4c2e-9f61-2a7b3c4d5e6f`);
    expect(html).toContain(unsubscribeUrl);
    expect(text).toContain(unsubscribeUrl);
  });

  it('speaks English to English readers, and copes with a missing name', () => {
    const { subject, html } = digestEmail(recipient({ language: 'en', name: null, outings: [], events: [], new_members: 1 }), SITE);
    expect(subject).toBe('This week on Le Ré-seau: 1 new member');
    expect(html).toContain('Hello,');
  });
});

describe('the unsubscribe link of mail apps', () => {
  it('reads a token, and nothing else', () => {
    expect(unsubscribeTokenOf('https://x.supabase.co/functions/v1/send-email-digest?unsubscribe=0d6f5c1e-8b4a-4c2e-9f61-2a7b3c4d5e6f'))
      .toBe('0d6f5c1e-8b4a-4c2e-9f61-2a7b3c4d5e6f');
    expect(unsubscribeTokenOf('https://x.supabase.co/functions/v1/send-email-digest?unsubscribe=1%27%20or%201=1')).toBeNull();
    expect(unsubscribeTokenOf('https://x.supabase.co/functions/v1/send-email-digest')).toBeNull();
  });
});
