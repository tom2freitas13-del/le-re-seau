import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import BottomNav from '@/components/BottomNav';

const DEEP_WATER = 'linear-gradient(160deg, hsl(196 55% 28%) 0%, hsl(199 60% 18%) 55%, hsl(200 65% 12%) 100%)';

interface PublicPageProps {
  title: string;
  tagline: string;
  crumbs: { to: string; label: string }[];
  children: ReactNode;
}

/** Layout of the public pages of a zone or a commune. */
export default function PublicPage({ title, tagline, crumbs, children }: PublicPageProps) {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-background pb-28" style={{ fontFamily: 'Jost, sans-serif' }}>
      <header className="text-white" style={{ background: DEEP_WATER }}>
        <div className="mx-auto max-w-3xl px-5 pb-12 pt-4 md:px-8 md:pb-16">
          <div className="flex min-h-11 items-center justify-between gap-4">
            <nav aria-label={t('zonePage.breadcrumb')}>
              <ol className="flex flex-wrap items-center gap-x-2 text-sm text-white/85">
                {crumbs.map(c => (
                  <li key={c.to} className="flex items-center gap-x-2">
                    <Link to={c.to} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">{c.label}</Link>
                    <span aria-hidden="true">/</span>
                  </li>
                ))}
                <li aria-current="page">{title}</li>
              </ol>
            </nav>
            {!user && (
              <Link to="/auth" className="inline-flex min-h-11 flex-shrink-0 items-center text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                {t('home.login')}
              </Link>
            )}
          </div>
          <h1 className="mt-12 font-display font-bold leading-none text-[clamp(2.5rem,9vw,4.5rem)] md:mt-16" style={{ letterSpacing: '-0.03em', textWrap: 'balance' }}>
            {title}
          </h1>
          <p className="mt-4 max-w-prose text-lg leading-snug text-white/90">{tagline}</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-10 px-5 py-10 md:px-8 md:py-14">{children}</main>
      {user && <BottomNav />}
    </div>
  );
}

export function PublicCta({ title, subtitle, to, label }: { title: string; subtitle: string; to: string; label: string }) {
  return (
    <section className="rounded-3xl px-6 py-10 text-white" style={{ background: 'linear-gradient(135deg, hsl(196 60% 22%), hsl(200 65% 15%))' }}>
      <h2 className="font-display text-3xl font-semibold" style={{ textWrap: 'balance' }}>{title}</h2>
      <p className="mb-6 mt-2 max-w-prose text-base text-white/85">{subtitle}</p>
      <Link to={to}
        className="inline-flex min-h-12 items-center rounded-full bg-white px-7 text-base font-semibold text-[hsl(196_60%_22%)] transition-shadow hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(200_65%_15%)]">
        {label}
      </Link>
    </section>
  );
}
