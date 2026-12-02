import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useSeo } from '@/lib/useSeo';
import { setPostAuthRedirect } from '@/lib/postAuthRedirect';
import PublicPage, { PublicCta } from '@/components/PublicPage';
import Activities from '@/pages/Activities';

interface PublicOuting {
  title: string; category: string; activity_date: string | null; activity_time: string | null; min_age: number | null;
  zone_name: string; zone_slug: string; participant_count: number; max_participants: number | null;
}

/** /activities/:id — the outing among the others for members, a preview for visitors. */
export default function OutingPage() {
  const { user, loading } = useAuth();
  const { id = '' } = useParams();
  if (loading) return null;
  return user ? <Activities /> : <OutingPreview id={id} />;
}

function OutingPreview({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const [outing, setOuting] = useState<PublicOuting | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('public_outing', { outing_id: id })
      .then(({ data }) => {
        if (cancelled) return;
        const found = data?.[0] ?? null;
        // After signing up or in, straight back to an outing that is still there.
        if (found) setPostAuthRedirect(`/activities/${id}`);
        setOuting(found);
      });
    return () => { cancelled = true; };
  }, [id]);

  // Reached through a private link: never in search engines.
  useSeo(outing?.title ? `${outing.title} | Le Ré-seau` : 'Le Ré-seau', t('outingPreview.metaDescription'), `/activities/${id}`, { noindex: true });

  if (outing === undefined) return null;

  const crumbs = [{ to: '/', label: t('zonePage.home') }];
  if (!outing) {
    return (
      <PublicPage title={t('outingPreview.goneTitle')} tagline={t('outingPreview.goneTagline')} crumbs={crumbs}>
        <PublicCta title={t('outingPreview.goneCtaTitle')} subtitle={t('outingPreview.goneCtaSubtitle')} to="/" label={t('outingPreview.goneCta')} />
      </PublicPage>
    );
  }

  const date = outing.activity_date
    ? new Date(`${outing.activity_date}T12:00:00`).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : t('outingPreview.noDate');
  const people = outing.max_participants
    ? t('outingPreview.peopleOf', { count: outing.participant_count, max: outing.max_participants })
    : t('outingPreview.people', { count: outing.participant_count });

  return (
    <PublicPage
      title={outing.title}
      tagline={t('outingPreview.tagline', { category: t(`activityCategories.${outing.category}`, { defaultValue: t('activityCategories.autre') }), zone: outing.zone_name })}
      crumbs={[...crumbs, { to: `/${outing.zone_slug}`, label: outing.zone_name }]}>
      <ul className="space-y-4 text-lg">
        <li className="flex items-center gap-3">
          <CalendarDays className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
          <span className="first-letter:uppercase">{date}</span>
        </li>
        {outing.activity_time && (
          <li className="flex items-center gap-3">
            <Clock className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" /> {outing.activity_time}
          </li>
        )}
        <li className="flex items-center gap-3">
          <Users className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" /> {people}
        </li>
        {outing.min_age != null && <li className="pl-8 text-base text-foreground/80">{t('outingPreview.minAge', { age: outing.min_age })}</li>}
      </ul>

      <PublicCta
        title={t('outingPreview.ctaTitle')}
        subtitle={t('outingPreview.ctaSubtitle')}
        to="/auth?mode=signup"
        label={t('outingPreview.cta')}
      />
      <p className="text-base text-foreground/80">
        {t('outingPreview.member')}{' '}
        <Link to="/auth" className="font-medium text-primary underline-offset-4 hover:underline">{t('home.login')}</Link>
      </p>
    </PublicPage>
  );
}
