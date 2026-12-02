import { Heart, Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface MessageLikeReadRowProps {
  likedByMe: boolean;
  likeCount: number;
  readCount: number;
  onToggleLike: () => void;
  onShowLikers: () => void;
  onShowViewers: () => void;
}

/** Petit cœur (like) + compteur de vues, affiché sous un message de groupe ou de salon. */
export default function MessageLikeReadRow({ likedByMe, likeCount, readCount, onToggleLike, onShowLikers, onShowViewers }: MessageLikeReadRowProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2.5 mt-1 px-1">
      <button aria-label={t('a11y.like')} aria-pressed={likedByMe} onClick={onToggleLike} className="flex items-center gap-1 text-muted-foreground hover:text-destructive transition-colors">
        <Heart className={cn('h-3.5 w-3.5', likedByMe && 'fill-destructive text-destructive')} />
      </button>
      {likeCount > 0 && (
        <button onClick={onShowLikers} aria-label={t('a11y.likers', { count: likeCount })} className="text-xs text-muted-foreground hover:underline" style={{ fontFamily: 'Jost, sans-serif' }}>
          {likeCount}
        </button>
      )}
      {readCount > 0 && (
        <button onClick={onShowViewers} aria-label={t('a11y.viewers', { count: readCount })} className="flex items-center gap-1 text-xs text-muted-foreground hover:underline" style={{ fontFamily: 'Jost, sans-serif' }}>
          <Eye className="h-3.5 w-3.5" /> {readCount}
        </button>
      )}
    </div>
  );
}
