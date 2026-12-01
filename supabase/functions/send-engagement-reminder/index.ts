// Edge Function : relance d'engagement (notification push générique) envoyée
// par la tâche planifiée `engagement-reminder-job` (voir migration engagement_reminder_job).
//
// Authentifiée par le secret partagé WEBHOOK_SECRET, comme send-push :
// auparavant, la clé publique du site suffisait pour la déclencher, donc
// n'importe qui pouvait inonder tous les abonnés de notifications.
// Déployée avec verify_jwt = false (le secret remplace le jeton).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

webpush.setVapidDetails(
  'mailto:contact@re-seau.fr',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

// Neutral wording: sent to members of every zone, whether or not something new
// happened there, so it must not announce news that may not exist.
const MESSAGES = [
  'Quoi de neuf près de chez toi ? Viens jeter un œil 🌊',
  'Une envie de sortie ? Propose-la à tes voisins 👋',
  'Un coup de main à donner ou à demander ? C\'est par ici 💬',
];

interface Subscription { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }

Deno.serve(async (req: Request) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: subs } = await supabase.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth');
    if (!subs?.length) return new Response('no subscriptions', { status: 200 });

    // Pas de relance pour les comptes bannis.
    const { data: banned } = await supabase.from('profiles').select('user_id').eq('is_banned', true);
    const bannedIds = new Set((banned ?? []).map((p: { user_id: string }) => p.user_id));
    const targets = (subs as Subscription[]).filter(s => !bannedIds.has(s.user_id));

    const text = MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
    const payload = JSON.stringify({ title: 'Le Ré-seau', body: text, url: '/' });

    await Promise.all(targets.map(async sub => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
      } catch (err) {
        // Abonnement expiré ou révoqué côté navigateur : on le supprime.
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        }
      }
    }));

    return new Response(JSON.stringify({ sent: targets.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error(err);
    return new Response('error', { status: 500 });
  }
});
