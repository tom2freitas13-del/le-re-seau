import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowLeft, Waves, Heart, Users, Shield, Instagram } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useSeo } from '@/lib/useSeo';
import HeroBackground from '@/components/home/HeroBackground';
import BottomNav from '@/components/BottomNav';

const TEAM = [
  { name: 'Hector De Giorgio', key: 'hector', insta: 'hector_dgrg', initials: 'HD' },
  { name: 'Noé Derain', key: 'noe', insta: 'noe.drn', initials: 'ND' },
  { name: 'Tom De Freitas', key: 'tom', insta: 'tom_defts', initials: 'TF' },
] as const;

export default function About() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  useSeo(`${t('about.title')} | Le Ré-seau`, t('about.heroSubtitle'), '/about');

  const handleBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <div className="min-h-screen pb-28 bg-background">

      {/* HEADER SIMPLE + PREMIUM */}
      <div className="sticky top-0 z-40 bg-background/80 backdrop-blur-md border-b border-border/50">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
          <button onClick={handleBack} aria-label={t('communityRules.back')} className="-ml-2 flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-xl md:text-2xl font-semibold">
            {t('about.title')}
          </h1>
        </div>
      </div>

      {/* HERO */}
      <section className="relative h-[45vh] min-h-[320px] overflow-hidden">
        <HeroBackground alt={t('home.heroPhotoAlt')} overlay="rgba(8,24,34,0.55)" />

        <div className="relative h-full flex flex-col justify-center items-center text-center px-6 text-white">
          <Waves className="h-10 w-10 mb-4" />
          <h2 className="font-display text-3xl md:text-5xl font-semibold max-w-2xl leading-tight">
            {t('about.heroTitle')}
          </h2>
          <p className="text-sm md:text-base mt-3 opacity-90 max-w-xl">
            {t('about.heroSubtitle')}
          </p>
        </div>
      </section>

      {/* STORY */}
      <section className="max-w-3xl mx-auto px-4 py-14 space-y-6">
        <h2 className="section-title text-center">
          {t('about.storyTitle')}
        </h2>

        <p className="text-muted-foreground leading-relaxed">
          {t('about.story1')}
        </p>

        <p className="text-muted-foreground leading-relaxed">
          {t('about.story2')}
        </p>

        <p className="text-muted-foreground leading-relaxed">
          {t('about.story3')}
        </p>

        <p className="text-muted-foreground leading-relaxed">
          {t('about.story4')}
        </p>
      </section>

      {/* VALUES */}
      <section className="max-w-5xl mx-auto px-4 grid md:grid-cols-3 gap-5 pb-14">

        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <Heart className="text-primary mb-3" />
            <h3 className="font-semibold mb-1">{t('about.missionTitle')}</h3>
            <p className="text-sm text-muted-foreground">
              {t('about.missionDesc')}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <Users className="text-primary mb-3" />
            <h3 className="font-semibold mb-1">{t('about.communityTitle')}</h3>
            <p className="text-sm text-muted-foreground">
              {t('about.communityDesc')}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardContent className="p-5">
            <Shield className="text-primary mb-3" />
            <h3 className="font-semibold mb-1">{t('about.privacyTitle')}</h3>
            <p className="text-sm text-muted-foreground">
              {t('about.privacyDesc')}
            </p>
          </CardContent>
        </Card>
      </section>

      {/* TEAM */}
      <section className="bg-sand/30 py-14">
        <div className="max-w-5xl mx-auto px-4">
          <h2 className="section-title mb-10 text-center">
            {t('about.teamTitle')}
          </h2>

          <div className="grid md:grid-cols-3 gap-6">
            {TEAM.map((m) => (
              <Card key={m.insta} className="rounded-2xl">
                <CardContent className="p-6 text-center">
                  <div className="h-16 w-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center font-semibold mb-4">
                    {m.initials}
                  </div>

                  <h3 className="font-semibold">{m.name}</h3>

                  <span className="text-xs text-primary">{t(`about.team.${m.key}.role`)}</span>

                  <p className="text-xs text-muted-foreground mt-3 mb-4">
                    {t(`about.team.${m.key}.bio`)}
                  </p>

                  <a
                    href={`https://instagram.com/${m.insta}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs flex items-center justify-center gap-2 text-primary underline"
                  >
                    <Instagram className="h-3 w-3" />
                    @{m.insta}
                  </a>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* LINKS */}
      <section className="max-w-lg mx-auto px-4 py-12 space-y-3">
        <h2 className="section-title mb-4 text-center">{t('about.learnMore')}</h2>

        <Link className="block text-primary underline text-sm" to="/community-rules">
          {t('about.communityRules')}
        </Link>

        <Link className="block text-primary underline text-sm" to="/privacy">
          {t('about.privacyPolicy')}
        </Link>

        <Link className="block text-primary underline text-sm" to="/terms">
          {t('about.terms')}
        </Link>

        <Link className="block text-primary underline text-sm" to="/legal-notice">
          {t('about.legalNotice')}
        </Link>
      </section>

      {/* CTA */}
      <section className="text-center px-4 pb-20">
        <h2 className="section-title mb-3">{t('about.ctaTitle')}</h2>
        <p className="text-muted-foreground mb-6">
          {t('about.ctaSubtitle')}
        </p>

        <Button
          onClick={() => navigate(user ? '/social' : '/auth')}
          className="rounded-full px-8"
        >
          {user ? t('about.ctaJoined') : t('about.ctaJoin')}
        </Button>
      </section>

      <BottomNav />
    </div>
  );
}