import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import BottomNav from '@/components/BottomNav';
import ModerationDecisions from '@/components/ModerationDecisions';

/** Moderation decisions about the signed-in member (link of their notification). */
export default function Decisions() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => { if (!loading && !user) navigate('/auth'); }, [loading, user, navigate]);
  if (loading || !user) return null;

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="sticky top-0 z-40 border-b border-border/50 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-4">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} aria-label={t('moderation.back')}
            className="-ml-2 flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-2xl font-semibold">{t('moderation.title')}</h1>
        </div>
      </div>
      <div className="mx-auto max-w-lg px-4 pt-6"><ModerationDecisions /></div>
      <BottomNav />
    </div>
  );
}
