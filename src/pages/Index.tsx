import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/integrations/supabase/client';
import { Users, Briefcase, MessageCircle, Calendar, ArrowRight, Waves, TreePine, Sun } from 'lucide-react';
import LocalImage from '@/components/LocalImage';
import { usePresence } from '@/lib/presence-context';
import BottomNav from '@/components/BottomNav';
import HomeFeed from '@/components/HomeFeed';
import TodayOnIsland from '@/components/TodayOnIsland';
import ZoneWaitlistBanner from '@/components/ZoneWaitlistBanner';
import ReferralBanner from '@/components/ReferralBanner';
import SocialContactBanner from '@/components/SocialContactBanner';
import { CITY_CONTENT } from '@/lib/cityContent';

// Photos locales : mets tes fichiers dans public/images/ et ils seront
// accessibles ici avec le chemin /images/nom-du-fichier.jpg
// Si une image n'existe pas encore, le dégradé de fond reste visible derrière
// (le <img> devient juste invisible via onError plutôt que de planter).

const audiences = [
  { emoji: '🧒', ageKey: 'home.audience1Age', textKey: 'home.audience1Text' },
  { emoji: '👨‍👩‍👧', ageKey: 'home.audience2Age', textKey: 'home.audience2Text' },
  { emoji: '🧓', ageKey: 'home.audience3Age', textKey: 'home.audience3Text' },
] as const;

const features = [
  { icon: Users, color: 'bg-ocean-light', iconColor: 'text-primary', titleKey: 'home.featureCommunityTitle', descKey: 'home.featureCommunityDesc', path: '/social' },
  { icon: Calendar, color: 'bg-pine-light', iconColor: 'text-pine', titleKey: 'home.featureActivitiesTitle', descKey: 'home.featureActivitiesDesc', path: '/activities' },
  { icon: MessageCircle, color: 'bg-pine-light', iconColor: 'text-pine', titleKey: 'home.featureDiscussionsTitle', descKey: 'home.featureDiscussionsDesc', path: '/discussions' },
  { icon: Briefcase, color: 'bg-sand-light', iconColor: 'text-gold', titleKey: 'home.featureJobsTitle', descKey: 'home.featureJobsDesc', path: '/jobs' },
] as const;

interface SiteStats {
  total_members: number;
  available_today: number;
  total_discussions: number;
}

// 8 emplacements pour la mosaïque "L'île en images".
// Renomme `label` selon le vrai lieu (ex: "Phare des Baleines"), et mets ta photo
// dans public/images/iledere/ avec le nom exact indiqué dans `src`.
// `aspect` varie pour donner l'effet mosaïque/Pinterest (certaines plus hautes, d'autres carrées).
const ISLAND_PHOTOS = [
  { src: '/images/iledere/photo-1.jpg', n: 1, emoji: '🏛️', bg: 'bg-ocean-light', aspect: 'aspect-[3/4]' },
  { src: '/images/iledere/photo-2.jpg', n: 2, emoji: '🏖️', bg: 'bg-sand-light', aspect: 'aspect-square' },
  { src: '/images/iledere/photo-3.jpg', n: 3, emoji: '🚲', bg: 'bg-pine-light', aspect: 'aspect-square' },
  { src: '/images/iledere/photo-4.jpg', n: 4, emoji: '⛵', bg: 'bg-ocean-light', aspect: 'aspect-[3/4]' },
  { src: '/images/iledere/photo-5.jpg', n: 5, emoji: '🌅', bg: 'bg-sand-light', aspect: 'aspect-[4/3]' },
  { src: '/images/iledere/photo-6.jpg', n: 6, emoji: '🥾', bg: 'bg-pine-light', aspect: 'aspect-square' },
  { src: '/images/iledere/photo-7.jpg', n: 7, emoji: '🍷', bg: 'bg-ocean-light', aspect: 'aspect-[3/4]' },
  { src: '/images/iledere/photo-8.jpg', n: 8, emoji: '🐚', bg: 'bg-sand-light', aspect: 'aspect-square' },
];

export default function Index() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  // BUG FIX (#8) : les statistiques ("+X membres", "Y disponibles aujourd'hui"...)
  // étaient des constantes en dur dans l'ancienne version, donc toujours identiques.
  // Ici on interroge réellement la base via la vue `site_stats`.
  const [stats, setStats] = useState<SiteStats | null>(null);
  const { onlineCount } = usePresence();

  useEffect(() => {
    supabase
      .from('site_stats')
      .select('*')
      .single()
      .then(({ data }) => { if (data) setStats(data as SiteStats); });
  }, []);

  return (
    <div className={`min-h-screen bg-background ${user ? 'pb-20' : ''}`}>

      {/* ── HERO ── */}
      <div className="relative h-screen min-h-[600px] max-h-[900px] overflow-hidden"
        style={{ background: 'linear-gradient(160deg, hsl(196 55% 28%) 0%, hsl(199 60% 18%) 55%, hsl(200 65% 12%) 100%)' }}>
        {/* Photo locale : public/images/hero.jpg — si le fichier n'existe pas,
            l'image disparaît simplement et le dégradé CSS reste visible */}
        {/* Image LCP : AVIF/WebP/JPEG responsive (≈35–180 Ko au lieu de 3,7 Mo),
            fetchpriority="high" (jamais loading="lazy" sur l'image LCP) et
            preload lancé depuis index.html pour ne pas attendre le bundle JS. */}
        <picture>
          <source type="image/avif" sizes="100vw"
            srcSet="/images/hero-800.avif 800w, /images/hero-1280.avif 1280w, /images/hero-1920.avif 1920w" />
          <source type="image/webp" sizes="100vw"
            srcSet="/images/hero-800.webp 800w, /images/hero-1280.webp 1280w, /images/hero-1920.webp 1920w" />
          <img
            src="/images/hero.jpg"
            srcSet="/images/hero-800.jpg 800w, /images/hero-1280.jpg 1280w, /images/hero-1920.jpg 1920w"
            sizes="100vw"
            width={1920}
            height={1277}
            alt="Île de Ré"
            // React 18 n'accepte que l'attribut en minuscules (la prop camelCase
            // déclenche un warning) ; le spread contourne le typage JSX.
            {...{ fetchpriority: 'high' }}
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        </picture>
        <div className="absolute inset-0"
          style={{ background: 'linear-gradient(to bottom, rgba(10,30,42,0.1) 0%, rgba(10,30,42,0.15) 40%, rgba(10,30,42,0.75) 80%, rgba(8,24,34,0.95) 100%)' }} />

        <div className="absolute top-6 left-1/2 -translate-x-1/2 w-[92%] max-w-sm glass-dark text-white rounded-2xl px-4 py-2 text-xs tracking-wider uppercase"
        style={{ fontFamily: 'Jost, sans-serif' }}>
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span className="whitespace-nowrap">{t('home.badgeIsland')}</span>
          <span>•</span>
          <span className="whitespace-nowrap">{t('home.badgeCommunity')}</span>
          <span>•</span>
          <span className="whitespace-nowrap">{t('home.badgeNoAds')}</span>
        </div>
      </div>

        <div className="absolute inset-0 flex flex-col items-center justify-end pb-16 px-6 text-center">
          <div className="animate-fade-up anim-d1">
            <div className="flex items-center justify-center gap-2 mb-4">
              <Waves className="h-5 w-5 text-sky-300" />
              <span className="text-sky-200 text-sm tracking-widest uppercase" style={{ fontFamily: 'Jost, sans-serif' }}>
                {t('home.welcomeTo')}
              </span>
              <Waves className="h-5 w-5 text-sky-300" />
            </div>
            <h1 className="font-display text-6xl md:text-7xl font-bold text-white mb-3" style={{ letterSpacing: '-0.03em', textShadow: '0 2px 30px rgba(0,0,0,0.3)' }}>
              Le Ré-seau
            </h1>
            <p className="text-white/80 text-lg md:text-xl max-w-sm mx-auto mb-8 font-light" style={{ fontFamily: 'Jost, sans-serif', fontWeight: 300 }}>
              {t('home.heroSubtitle')}
            </p>
          </div>

          <div className="animate-fade-up anim-d2 flex flex-col sm:flex-row gap-3 w-full max-w-sm">
            <button
              onClick={() => navigate(user ? '/social' : '/auth')}
              className="flex-1 btn-ocean text-center py-4 text-base font-semibold"
              style={{ boxShadow: '0 8px 32px rgba(28,94,120,0.4)' }}>
              {user ? t('home.ctaJoin') : t('home.ctaCreateProfile')}
            </button>
            <button
              onClick={() => navigate('/social')}
              className="flex-1 glass text-foreground rounded-full px-6 py-4 text-sm font-medium tracking-wide transition-all hover:bg-white/90"
              style={{ fontFamily: 'Jost, sans-serif' }}>
              {t('home.ctaDiscover')}
            </button>
          </div>

          {/* Social proof — donnée réelle, plus une constante en dur */}
          <div className="animate-fade-up anim-d3 mt-6 flex items-center gap-3 text-white/60 text-sm"
            style={{ fontFamily: 'Jost, sans-serif' }}>
            <div className="flex -space-x-2">
              {['🏄', '⛵', '🚲', '🍷'].map((e, i) => (
                <div key={i} className="h-8 w-8 rounded-full bg-white/20 border-2 border-white/30 flex items-center justify-center text-sm">{e}</div>
              ))}
            </div>
            <span>
              {stats ? t('home.memberCount', { count: stats.total_members }) : t('home.joinFirstMembers')}
            </span>
            {onlineCount > 0 && (
              <span className="flex items-center gap-1.5 pl-2 border-l border-white/20">
                <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
                {t('home.onlineCount', { count: onlineCount })}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── AUJOURD'HUI SUR L'ÎLE (météo, activités du jour, bons plans) ── */}
      {user && (
        <div className="px-4 pt-8 max-w-lg mx-auto space-y-4">
          <ZoneWaitlistBanner />
          <TodayOnIsland />
        </div>
      )}

      {/* ── PARRAINAGE MIS EN AVANT (le plus gros levier de points) ── */}
      {user && (
        <div className="px-4 pt-4 max-w-lg mx-auto">
          <ReferralBanner />
        </div>
      )}
      
      {/* ── CONTACT / INSTAGRAM ── */}
      <div className="px-4 pt-4 max-w-lg mx-auto">
        <SocialContactBanner />
      </div>

      {/* ── FIL DE LA COMMUNAUTÉ (photos partagées par les membres) ── */}
      <HomeFeed />

      {/* ── POUR TOUS LES ÂGES ── */}
      <div className="px-4 py-14 max-w-lg mx-auto">
        <div className="text-center mb-10">
          <span className="pill bg-sand-light text-sand-dark mb-3 inline-block">{t('home.audienceBadge')}</span>
          <h2 className="section-title mb-3">{t('home.audienceTitle')}</h2>
          <p className="text-muted-foreground text-sm" style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('home.audienceSubtitle')}
          </p>
        </div>

        <div className="space-y-4">
          {audiences.map((a) => (
            <div key={a.ageKey} className="card-premium p-5 flex items-start gap-4">
              <div className="text-3xl flex-shrink-0">{a.emoji}</div>
              <div>
                <div className="pill bg-ocean-light text-primary inline-block mb-1.5">{t(a.ageKey)}</div>
                <p className="text-sm text-foreground/80" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.6 }}>{t(a.textKey)}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── STATS RÉELLES ── */}
      {stats && (
        <div className="px-4 pb-14 max-w-lg mx-auto grid grid-cols-3 gap-3">
          <div className="card-premium p-4 text-center">
            <p className="font-display text-2xl font-semibold text-primary">{stats.total_members}</p>
            <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.statsMembers')}</p>
          </div>
          <div className="card-premium p-4 text-center">
            <p className="font-display text-2xl font-semibold text-primary">{stats.available_today}</p>
            <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.statsAvailable')}</p>
          </div>
          <div className="card-premium p-4 text-center">
            <p className="font-display text-2xl font-semibold text-primary">{stats.total_discussions}</p>
            <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.statsDiscussions')}</p>
          </div>
        </div>
      )}

      {/* ── FEATURES ── */}
      <div className="px-4 pb-14 max-w-lg mx-auto">
        <div className="text-center mb-8">
          <h2 className="section-title mb-2">{t('home.featuresTitle')}</h2>
        </div>
        <div className="space-y-3">
          {features.map((f) => (
            <button key={f.titleKey} onClick={() => navigate(user ? f.path : '/auth')}
              className="card-premium p-5 flex items-center gap-4 w-full text-left group">
              <div className={`h-14 w-14 rounded-2xl ${f.color} flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105`}>
                <f.icon className={`h-7 w-7 ${f.iconColor}`} strokeWidth={1.5} />
              </div>
              <div className="flex-1">
                <h3 className="font-display text-xl font-semibold mb-0.5">{t(f.titleKey)}</h3>
                <p className="text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.5 }}>{t(f.descKey)}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all flex-shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* ── ILE EN IMAGES ── */}
      <div className="px-4 pb-14 max-w-lg mx-auto">
        <h2 className="section-title mb-6 text-center">{t('home.islandPhotosTitle')}</h2>
        {/* Mosaïque façon Pinterest : mets tes photos dans public/images/iledere/
            avec les noms ci-dessous (photo-1.jpg à photo-8.jpg). Tant qu'une photo
            n'y est pas, un visuel emoji+couleur s'affiche à la place de celle-ci. */}
        <div style={{ columns: 2, columnGap: '0.75rem' }}>
          {ISLAND_PHOTOS.map((p) => {
            const label = t('home.islandPhotoLabel', { n: p.n });
            return (
              <LocalImage
                key={p.src}
                src={p.src}
                alt={label}
                fallbackEmoji={p.emoji}
                fallbackLabel={label}
                fallbackBg={p.bg}
                className={`rounded-2xl w-full mb-3 break-inside-avoid ${p.aspect}`}
              />
            );
          })}
        </div>
        <p className="text-center text-xs text-muted-foreground mt-3" style={{ fontFamily: 'Jost, sans-serif' }}>
        </p>
      </div>

      {/* ── CTA FINAL ── */}
      <div className="mx-4 mb-8 rounded-3xl overflow-hidden relative" style={{ background: 'linear-gradient(135deg, hsl(196 60% 22%), hsl(200 65% 15%))' }}>
        <div className="absolute inset-0 opacity-10"
          style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg width='40' height='40' viewBox='0 0 40 40' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='white' fill-opacity='1'%3E%3Ccircle cx='20' cy='20' r='1'/%3E%3C/g%3E%3C/svg%3E")` }} />
        <div className="relative px-8 py-10 text-center">
          <Sun className="h-8 w-8 text-yellow-300 mx-auto mb-3 animate-float" />
          <h2 className="font-display text-3xl font-semibold text-white mb-2">
            {t('home.ctaFinalTitle')}
          </h2>
          <p className="text-white/70 text-sm mb-6 max-w-xs mx-auto" style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('home.ctaFinalSubtitle')}
          </p>
          <button onClick={() => navigate(user ? '/social' : '/auth')}
            className="bg-white text-primary rounded-full px-8 py-3.5 font-semibold text-sm tracking-wide hover:shadow-xl transition-all hover:-translate-y-0.5"
            style={{ fontFamily: 'Jost, sans-serif' }}>
            {user ? t('home.ctaFinalJoined') : t('home.ctaFinalCreate')}
          </button>
        </div>
      </div>

      {/* ── VILLAGES DE L'ÎLE (liens internes, utile aussi pour le référencement) ── */}
      <div className="border-t border-border/50 mt-10 py-10 bg-sand/20">
        <div className="max-w-lg mx-auto px-4">
          <h2 className="section-title mb-6 text-center text-xl">{t('home.citiesTitle')}</h2>
          <div className="flex flex-wrap justify-center gap-2">
            {CITY_CONTENT.map(c => (
              <Link key={c.slug} to={`/ile-de-re/${c.slug}`}
                className="pill bg-secondary text-foreground hover:bg-ocean-light hover:text-primary transition-colors flex items-center gap-1">
                {c.emoji} {c.name}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* ── FOOTER LEGAL ── */}
      <footer className="border-t border-border/50">
        <div className="max-w-lg mx-auto px-4 py-10 text-center space-y-6">

          {/* Branding */}
          <div className="flex items-center justify-center gap-2 text-muted-foreground">
            <TreePine className="h-4 w-4" />
            <span className="font-display font-semibold tracking-widest text-foreground/60">
              Le Ré-seau
            </span>
            <TreePine className="h-4 w-4" />
          </div>

          <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('home.footerTagline')}
          </p>

          {/* Links */}
          <div className="flex flex-col gap-2 text-sm">
            <Link to="/about" className="text-primary hover:underline">
              {t('home.footerAbout')}
            </Link>

            <Link to="/community-rules" className="text-primary hover:underline">
              {t('home.footerRules')}
            </Link>

            <Link to="/privacy" className="text-primary hover:underline">
              {t('home.footerPrivacy')}
            </Link>

            <Link to="/terms" className="text-primary hover:underline">
              {t('home.footerTerms')}
            </Link>
          </div>

          {/* Legal mini line */}
          <p className="text-[11px] text-muted-foreground pt-4 border-t border-border/40">
            © {new Date().getFullYear()} Le Ré-seau — {t('home.footerRights')}
          </p>

        </div>
      </footer>

      {user && <BottomNav />}
    </div>
  );
}
