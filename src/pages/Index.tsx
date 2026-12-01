import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Users, Briefcase, MessageCircle, Calendar } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { usePrerendered } from '@/lib/prerender';
import { useSeo } from '@/lib/useSeo';
import { useZoneStatus } from '@/lib/useZoneStatus';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import HomeFeed from '@/components/HomeFeed';
import TodayOnIsland from '@/components/TodayOnIsland';
import ZoneWaitlistBanner from '@/components/ZoneWaitlistBanner';
import ReferralBanner from '@/components/ReferralBanner';
import SocialContactBanner from '@/components/SocialContactBanner';
import MemberHero from '@/components/home/MemberHero';
import OriginSection from '@/components/home/OriginSection';
import VisitorHero from '@/components/home/VisitorHero';

const audiences = [
  { emoji: '⚽', ageKey: 'home.audience1Age', textKey: 'home.audience1Text' },
  { emoji: '👨‍👩‍👧', ageKey: 'home.audience2Age', textKey: 'home.audience2Text' },
  { emoji: '🧓', ageKey: 'home.audience3Age', textKey: 'home.audience3Text' },
] as const;

const features = [
  { icon: Users, color: 'bg-ocean-light', iconColor: 'text-primary', titleKey: 'home.featureCommunityTitle', descKey: 'home.featureCommunityDesc', path: '/social' },
  { icon: Calendar, color: 'bg-pine-light', iconColor: 'text-pine', titleKey: 'home.featureActivitiesTitle', descKey: 'home.featureActivitiesDesc', path: '/activities' },
  { icon: MessageCircle, color: 'bg-pine-light', iconColor: 'text-pine', titleKey: 'home.featureDiscussionsTitle', descKey: 'home.featureDiscussionsDesc', path: '/discussions' },
  { icon: Briefcase, color: 'bg-sand-light', iconColor: 'text-gold', titleKey: 'home.featureJobsTitle', descKey: 'home.featureJobsDesc', path: '/jobs' },
] as const;

const FOOTER_LINKS = [
  { to: '/about', key: 'home.footerAbout' },
  { to: '/community-rules', key: 'home.footerRules' },
  { to: '/privacy', key: 'home.footerPrivacy' },
  { to: '/terms', key: 'home.footerTerms' },
  { to: '/legal-notice', key: 'about.legalNotice' },
] as const;

export default function Index() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const { status, isWaiting } = useZoneStatus();
  // Donnée réelle (vue `site_stats`), jamais une constante en dur.
  const [members, setMembers] = useState<number | null>(usePrerendered<number>('members') ?? null);

  useSeo(t('home.metaTitle'), t('home.metaDescription'), '/');

  useEffect(() => {
    supabase.from('site_stats').select('*').single()
      .then(({ data }) => { if (data) setMembers(data.total_members); });
  }, []);

  return (
    <div className={`min-h-screen bg-background ${user ? 'pb-20' : ''}`}>
      {user ? <MemberHero inOpenZone={status !== null && !isWaiting} /> : <VisitorHero loading={loading} />}

      {user && (
        <>
          <div className="px-4 pt-8 max-w-lg mx-auto space-y-4">
            <ZoneWaitlistBanner status={status} isWaiting={isWaiting} />
            <TodayOnIsland />
            {/* Parrainage mis en avant : le plus gros levier de points */}
            <ReferralBanner />
          </div>
          <HomeFeed />
        </>
      )}

      <section aria-labelledby="features-title" className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-20">
        <h2 id="features-title" className="section-title mb-8 text-4xl">{t('home.featuresTitle')}</h2>
        <ul className="grid gap-x-10 gap-y-4 md:grid-cols-2">
          {features.map(f => (
            <li key={f.titleKey}>
              <Link to={user ? f.path : '/auth?mode=signup'}
                className="-mx-3 flex items-start gap-4 rounded-2xl p-3 transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <span className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ${f.color}`}>
                  <f.icon className={`h-6 w-6 ${f.iconColor}`} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-2xl font-semibold leading-tight">{t(f.titleKey)}</h3>
                  <p className="mt-1 text-base leading-relaxed text-foreground/80" style={{ fontFamily: 'Jost, sans-serif' }}>{t(f.descKey)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <OriginSection members={members} />

      <section aria-labelledby="audience-title" className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-20">
        <h2 id="audience-title" className="section-title text-4xl">{t('home.audienceTitle')}</h2>
        <p className="mb-8 mt-2 text-base text-foreground/80" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.audienceSubtitle')}</p>
        <ul className="grid gap-8 md:grid-cols-3">
          {audiences.map(a => (
            <li key={a.ageKey}>
              <span className="text-3xl" aria-hidden="true">{a.emoji}</span>
              <h3 className="mt-2 font-display text-2xl font-semibold">{t(a.ageKey)}</h3>
              <p className="mt-1 text-base leading-relaxed text-foreground/80" style={{ fontFamily: 'Jost, sans-serif' }}>{t(a.textKey)}</p>
            </li>
          ))}
        </ul>
      </section>

      {!user && !loading && (
        <section aria-labelledby="cta-title" className="mx-4 mb-8 mt-10 rounded-3xl px-6 py-12 text-center md:mx-auto md:max-w-5xl"
          style={{ background: 'linear-gradient(135deg, hsl(196 60% 22%), hsl(200 65% 15%))' }}>
          <h2 id="cta-title" className="font-display text-4xl font-semibold text-white">{t('home.ctaFinalTitle')}</h2>
          <p className="mx-auto mb-7 mt-3 max-w-md text-base text-white/85" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.ctaFinalSubtitle')}</p>
          <Link to="/auth?mode=signup"
            className="inline-block rounded-full bg-white px-8 py-3.5 text-base font-semibold text-[hsl(196_60%_22%)] transition-shadow hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(200_65%_15%)]"
            style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('home.ctaFinalCreate')}
          </Link>
        </section>
      )}

      <div className="mx-auto mb-12 mt-6 max-w-lg px-4">
        <SocialContactBanner />
      </div>

      <footer className="border-t border-border/50">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-5 py-10 md:flex-row md:items-start md:justify-between md:px-8" style={{ fontFamily: 'Jost, sans-serif' }}>
          <div className="max-w-xs">
            <p className="font-display text-xl font-semibold">Le Ré-seau</p>
            <p className="mt-1 text-sm text-foreground/75">{t('home.footerTagline')}</p>
            <p className="mt-4 text-xs text-foreground/70">© {new Date().getFullYear()} Le Ré-seau. {t('home.footerRights')}</p>
          </div>
          <ul className="grid gap-1 text-sm">
            {FOOTER_LINKS.map(l => (
              <li key={l.to}>
                <Link to={l.to} className="inline-flex min-h-9 items-center text-primary hover:underline">{t(l.key)}</Link>
              </li>
            ))}
          </ul>
        </div>
      </footer>

      {user && <BottomNav />}
    </div>
  );
}
