import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/lib/auth-context';
import { ADULT_AGE } from '@/lib/minors';
import BottomNav from '@/components/BottomNav';

const font = { fontFamily: 'Jost, sans-serif' } as const;
const MIN = 30;
const MAX = 1000;

type Application = Database['public']['Functions']['my_moderator_application']['Returns'][number];

/** What a zone moderator does, the charter they accept, and how to apply. */
export default function BecomeModerator() {
  const { t } = useTranslation();
  const { user, loading, isModerator, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [application, setApplication] = useState<Application | null>(null);
  const [age, setAge] = useState<number | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const [mine, profile] = await Promise.all([
      supabase.rpc('my_moderator_application'),
      supabase.from('profiles').select('age').eq('user_id', user.id).single(),
    ]);
    setFailed(!!mine.error || !!profile.error);
    setApplication(mine.data?.[0] ?? null);
    if (!profile.error) setAge(profile.data?.age ?? null);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const charter = t('becomeModerator.charter', { returnObjects: true }) as string[];
  const pending = application?.status === 'pending';

  const withdraw = async () => {
    const { error } = await supabase.rpc('withdraw_moderator_application');
    if (error) { toast.error(t('becomeModerator.error')); return; }
    toast.success(t('becomeModerator.withdrawn'));
    load();
  };

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="sticky top-0 z-40 border-b border-border/50 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-4">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} aria-label={t('moderation.back')}
            className="-ml-2 flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-2xl font-semibold">{t('becomeModerator.title')}</h1>
        </div>
      </div>

      <div className="mx-auto max-w-lg space-y-8 px-4 pt-8 text-base leading-relaxed" style={font}>
        <p>{t('becomeModerator.intro')}</p>

        <section aria-labelledby="charter-title">
          <h2 id="charter-title" className="mb-3 font-display text-2xl font-semibold">{t('becomeModerator.charterTitle')}</h2>
          <ul className="list-disc space-y-2 pl-5 text-foreground/85">{charter.map(item => <li key={item}>{item}</li>)}</ul>
        </section>

        <section aria-labelledby="apply-title" className="card-premium p-5">
          <h2 id="apply-title" className="mb-3 font-display text-2xl font-semibold">{t('becomeModerator.applyTitle')}</h2>
          {loading ? null : !user ? (
            <Link to="/auth" className="btn-ocean inline-block px-6 py-3">{t('becomeModerator.signIn')}</Link>
          ) : failed ? (
            <p role="alert">{t('becomeModerator.loadError')}{' '}<button onClick={load} className="font-medium text-primary underline">{t('moderation.retry')}</button></p>
          ) : age === undefined ? (
            <div className="h-24 animate-pulse rounded-xl bg-muted" />
          ) : isModerator || isAdmin ? (
            <p>{t('becomeModerator.already')}{' '}<Link to="/admin" className="text-primary underline">{t('becomeModerator.openModeration')}</Link></p>
          ) : pending ? (
            <div className="space-y-3">
              <p>{t('becomeModerator.pending', { zone: application.zone_name ?? t('becomeModerator.noZone') })}</p>
              <button onClick={withdraw} className="min-h-10 text-sm font-medium text-primary underline underline-offset-4">{t('becomeModerator.withdraw')}</button>
            </div>
          ) : (
            <>
              {application?.status === 'declined' && (
                <p className="mb-4 rounded-xl bg-secondary/60 px-3 py-2.5 text-sm">{t('becomeModerator.declined')}{application.answer && <> {application.answer}</>}</p>
              )}
              {age === null || age < ADULT_AGE
                ? <p>{t('becomeModerator.adultsOnly', { age: ADULT_AGE })}</p>
                : <ApplicationForm onSent={load} />}
            </>
          )}
        </section>
      </div>
      {user && <BottomNav />}
    </div>
  );
}

function ApplicationForm({ onSent }: { onSent: () => void }) {
  const { t } = useTranslation();
  const [motivation, setMotivation] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const tooShort = submitted && motivation.trim().length < MIN;
  const notAccepted = submitted && !accepted;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (motivation.trim().length < MIN || !accepted) return;
    setSending(true);
    const { error } = await supabase.rpc('apply_as_moderator', { motivation: motivation.trim() });
    setSending(false);
    if (error) { toast.error(t('becomeModerator.error')); return; }
    toast.success(t('becomeModerator.sent'));
    onSent();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 text-sm">
      <div>
        <label htmlFor="motivation" className="mb-1.5 block font-medium">{t('becomeModerator.motivationLabel')}</label>
        <textarea id="motivation" value={motivation} onChange={e => setMotivation(e.target.value)} rows={5} maxLength={MAX}
          aria-invalid={tooShort} aria-describedby="motivation-hint"
          className="w-full resize-none rounded-xl border border-border bg-background px-4 py-3 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm" />
        <p id="motivation-hint" className={`mt-1 text-xs ${tooShort ? 'text-destructive' : 'text-muted-foreground'}`}>
          {tooShort ? t('becomeModerator.motivationRequired', { count: MIN }) : t('becomeModerator.motivationHint')}
        </p>
      </div>
      <div>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} aria-invalid={notAccepted}
            aria-describedby={notAccepted ? 'charter-error' : undefined} className="mt-0.5 h-5 w-5 flex-shrink-0 accent-[hsl(var(--primary))]" />
          <span>{t('becomeModerator.accept')}</span>
        </label>
        {notAccepted && <p id="charter-error" className="mt-1 text-xs text-destructive">{t('becomeModerator.acceptRequired')}</p>}
      </div>
      <button type="submit" disabled={sending} className="btn-ocean w-full py-3 disabled:opacity-50">{t('becomeModerator.send')}</button>
    </form>
  );
}
