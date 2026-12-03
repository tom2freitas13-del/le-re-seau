// Edge Function: the weekly summary by email (migration email_digest), sent
// through the Brevo API from noreply@re-seau.fr, the domain authenticated there.
//
// Two ways in, deployed with verify_jwt = false:
// - the weekly job (trigger_email_digest), authenticated by WEBHOOK_SECRET;
//   {"dry_run": true} only counts. Does nothing while BREVO_API_KEY is not set.
// - "?unsubscribe=<token>": the one-click unsubscribe of mail apps
//   (List-Unsubscribe-Post); the random token is the proof.
// Counts only in answers and logs: never an address.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { digestEmail, unsubscribeTokenOf, type DigestRecipient } from './digest.ts';

const SITE = 'https://re-seau.fr';
const SENDER = { name: 'Le Ré-seau', email: 'noreply@re-seau.fr' };
// The free Brevo plan sends 300 emails a day, sign-up emails included.
const MAX_PER_RUN = 250;

Deno.serve(async (req: Request) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const token = unsubscribeTokenOf(req.url);
  if (token) {
    await supabase.rpc('unsubscribe_email_digest', { unsubscribe_token: token });
    // Same answer whether the token existed or not.
    return new Response('OK', { status: 200 });
  }

  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }
  const { dry_run = false } = await req.json().catch(() => ({}));
  const apiKey = Deno.env.get('BREVO_API_KEY');

  const { data, error } = await supabase.rpc('email_digest_batch', { max_rows: MAX_PER_RUN });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const recipients = (data ?? []) as DigestRecipient[];

  if (dry_run || !apiKey) {
    const result = { dry_run: true, key_set: !!apiKey, recipients: recipients.length };
    console.log('send-email-digest', JSON.stringify(result));
    return Response.json(result);
  }

  const self = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-email-digest`;
  const sent: string[] = [];
  // Brevo answer status → count, to understand a failure without any address.
  const failed: Record<number, number> = {};
  for (const r of recipients) {
    const email = digestEmail(r, SITE);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: SENDER,
        to: [{ email: r.email, ...(r.name ? { name: r.name } : {}) }],
        subject: email.subject,
        htmlContent: email.html,
        textContent: email.text,
        tags: ['weekly-digest'],
        headers: {
          'List-Unsubscribe': `<${self}?unsubscribe=${r.token}>, <${email.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
    });
    if (res.ok) sent.push(r.user_id); else failed[res.status] = (failed[res.status] ?? 0) + 1;
    await res.body?.cancel();
  }
  if (sent.length) await supabase.rpc('mark_email_digest_sent', { recipients: sent });

  const result = { dry_run: false, recipients: recipients.length, sent: sent.length, failed };
  console.log('send-email-digest', JSON.stringify(result));
  return Response.json(result);
});
