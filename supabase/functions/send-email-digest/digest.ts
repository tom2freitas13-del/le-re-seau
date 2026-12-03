// Content of the weekly email (send-email-digest). Plain TypeScript: runs in
// Deno and in the tests. Every value from the database is escaped.

export interface DigestRecipient {
  user_id: string;
  email: string;
  name: string | null;
  language: string;
  zone_name: string;
  token: string;
  new_members: number;
  outings: { id: string; title: string; date: string; time: string | null }[];
  events: { title: string; starts_on: string; ends_on: string | null; place: string | null }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Token of a one-click unsubscribe request (List-Unsubscribe-Post). */
export function unsubscribeTokenOf(url: string): string | null {
  const token = new URL(url).searchParams.get('unsubscribe');
  return token && UUID.test(token) ? token : null;
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const plural = (n: number, one: string, other: string) => `${n} ${n > 1 ? other : one}`;

const TEXT = {
  fr: {
    locale: 'fr-FR',
    subject: 'Cette semaine sur Le Ré-seau',
    outing: ['sortie', 'sorties'], event: ['événement', 'événements'], member: ['nouveau membre', 'nouveaux membres'],
    hello: (name: string | null) => (name ? `Bonjour ${name},` : 'Bonjour,'),
    intro: (zone: string) => `Voici ce qui se prépare dans la communauté ${zone}.`,
    outings: 'Les prochaines sorties', events: 'L’agenda du coin',
    newcomers: (n: string) => `${n} cette semaine : pense à leur dire bonjour.`,
    cta: 'Voir toutes les sorties',
    why: 'Tu reçois ce résumé parce que tu l’as demandé dans tes réglages.',
    stop: 'Ne plus recevoir ce résumé',
  },
  en: {
    locale: 'en-GB',
    subject: 'This week on Le Ré-seau',
    outing: ['outing', 'outings'], event: ['event', 'events'], member: ['new member', 'new members'],
    hello: (name: string | null) => (name ? `Hello ${name},` : 'Hello,'),
    intro: (zone: string) => `Here is what is coming up in the ${zone} community.`,
    outings: 'Next outings', events: 'Local agenda',
    newcomers: (n: string) => `${n} this week: say hello to them.`,
    cta: 'See all outings',
    why: 'You get this summary because you asked for it in your settings.',
    stop: 'Stop this summary',
  },
} as const;

export function digestEmail(r: DigestRecipient, site: string) {
  const t = r.language === 'en' ? TEXT.en : TEXT.fr;
  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const unsubscribeUrl = `${site}/unsubscribe?token=${encodeURIComponent(r.token)}`;

  const counts = [
    r.outings.length && plural(r.outings.length, t.outing[0], t.outing[1]),
    r.events.length && plural(r.events.length, t.event[0], t.event[1]),
    !r.outings.length && !r.events.length && r.new_members && plural(r.new_members, t.member[0], t.member[1]),
  ].filter(Boolean).join(', ');
  const subject = `${t.subject}${r.language === 'en' ? ':' : ' :'} ${counts}`;

  const outings = r.outings.map(o => ({
    text: `${day(o.date)}${o.time ? `, ${o.time}` : ''} : ${o.title}`,
    html: `<li style="margin:0 0 8px"><a href="${site}/activities/${encodeURIComponent(o.id)}" style="color:#1c5e78;font-weight:600">${escape(o.title)}</a><br><span style="color:#55656d">${escape(day(o.date))}${o.time ? `, ${escape(o.time)}` : ''}</span></li>`,
  }));
  const events = r.events.map(e => {
    const when = e.ends_on && e.ends_on !== e.starts_on ? `${day(e.starts_on)} → ${day(e.ends_on)}` : day(e.starts_on);
    return {
      text: `${when}${e.place ? `, ${e.place}` : ''} : ${e.title}`,
      html: `<li style="margin:0 0 8px"><strong>${escape(e.title)}</strong><br><span style="color:#55656d">${escape(when)}${e.place ? `, ${escape(e.place)}` : ''}</span></li>`,
    };
  });
  const newcomers = r.new_members > 0 ? t.newcomers(plural(r.new_members, t.member[0], t.member[1])) : '';

  const section = (title: string, items: { html: string }[]) =>
    items.length ? `<h2 style="font-size:18px;margin:24px 0 8px">${title}</h2><ul style="padding-left:18px;margin:0">${items.map(i => i.html).join('')}</ul>` : '';

  const html = `<!doctype html><html lang="${r.language === 'en' ? 'en' : 'fr'}"><body style="margin:0;background:#f5f7f8">
<div style="max-width:560px;margin:0 auto;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d2a30;background:#ffffff">
<p style="font-size:20px;font-weight:700;color:#1c5e78;margin:0 0 16px">Le Ré-seau</p>
<p>${escape(t.hello(r.name))}</p>
<p>${escape(t.intro(r.zone_name))}</p>
${section(t.outings, outings)}
${section(t.events, events)}
${newcomers ? `<p style="margin-top:24px">${escape(newcomers)}</p>` : ''}
<p style="margin:28px 0"><a href="${site}/activities" style="background:#1c5e78;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${t.cta}</a></p>
<p style="font-size:13px;color:#55656d;border-top:1px solid #e3e8ea;padding-top:16px">${t.why}<br><a href="${unsubscribeUrl}" style="color:#55656d">${t.stop}</a></p>
</div></body></html>`;

  const text = [
    t.hello(r.name), '', t.intro(r.zone_name),
    ...(outings.length ? ['', `${t.outings} :`, ...outings.map(o => `- ${o.text}`)] : []),
    ...(events.length ? ['', `${t.events} :`, ...events.map(e => `- ${e.text}`)] : []),
    ...(newcomers ? ['', newcomers] : []),
    '', `${t.cta} : ${site}/activities`, '', t.why, `${t.stop} : ${unsubscribeUrl}`,
  ].join('\n');

  return { subject, html, text, unsubscribeUrl };
}
