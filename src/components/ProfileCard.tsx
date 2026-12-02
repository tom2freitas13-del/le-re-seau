import { MessageCircle, Instagram, Linkedin, Star, MoreVertical, ShieldCheck, UserPlus, Store } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { avatarFallbackInitial, AMBASSADOR_REFERRAL_THRESHOLD } from '@/lib/constants';
import { ReportModal } from '@/components/ReportModal';
import BlockButton from '@/components/BlockButton';
import { useBlockedUsers } from '@/lib/useBlockedUsers';
import ProfileDetailModal from '@/components/ProfileDetailModal';
import { usePresence } from '@/lib/presence-context';
import CommunityLevelBadge from '@/components/CommunityLevelBadge';

export interface ProfileCardProfile {
  id: string;
  user_id: string;
  name: string | null;
  age: number | null;
  bio: string | null;
  photo_url: string | null;
  interests: string[] | null;
  status: string | null;
  availability: string | null;
  instagram?: string | null;
  linkedin?: string | null;
  is_admin?: boolean | null;
  is_pro?: boolean | null;
  referral_count?: number | null;
  available_now_until?: string | null;
}

// "Disponible maintenant" est éphémère (2h, voir Profile.tsx) — calculé à
// l'affichage plutôt que stocké comme un booléen, pour ne pas avoir besoin
// d'un job de nettoyage : passé le délai, ce n'est plus vrai tout seul.
export function isAvailableNow(profile: Pick<ProfileCardProfile, 'available_now_until'>): boolean {
  return !!profile.available_now_until && new Date(profile.available_now_until).getTime() > Date.now();
}

export function AdminBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  if (compact) {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-amber-400 to-amber-600 flex-shrink-0" title={t('profileCard.admin')}>
        <ShieldCheck className="h-2.5 w-2.5 text-white" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white flex-shrink-0">
      <ShieldCheck className="h-3 w-3" /> {t('profileCard.admin')}
    </span>
  );
}

export function AmbassadorBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  if (compact) {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-primary to-pine flex-shrink-0" title={t('profileCard.ambassador')}>
        <UserPlus className="h-2.5 w-2.5 text-white" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-primary to-pine px-2 py-0.5 text-[10px] font-semibold text-white flex-shrink-0">
      <UserPlus className="h-3 w-3" /> {t('profileCard.ambassador')}
    </span>
  );
}

export function ProBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  if (compact) {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-sky-400 to-blue-600 flex-shrink-0" title={t('profileCard.pro')}>
        <Store className="h-2.5 w-2.5 text-white" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-sky-400 to-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white flex-shrink-0">
      <Store className="h-3 w-3" /> {t('profileCard.pro')}
    </span>
  );
}

export function AvailableNowBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  if (compact) {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-green-500 flex-shrink-0" title={t('profileCard.availableNow')}>
        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-semibold text-white flex-shrink-0">
      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> {t('profileCard.availableNow')}
    </span>
  );
}

interface ProfileCardProps {
  profile: ProfileCardProfile;
  matchScore?: number;
  totalPoints?: number;
}

// Le libellé affiché vient de la traduction i18n (clés statusLabels.*/interestOptions.*
// nommées d'après ces mêmes clés d'objet) — voir usages ci-dessous et dans ProfileDetailModal.
export const statusConfig: Record<string, { color: string; dot: string }> = {
  resident: { color: 'bg-pine-light text-pine', dot: 'bg-pine' },
  frequent: { color: 'bg-ocean-light text-primary', dot: 'bg-primary' },
  vacation: { color: 'bg-sand-light text-sand-dark', dot: 'bg-gold' },
};

export const interestConfig: Record<string, { emoji: string }> = {
  plage: { emoji: '🏖️' },
  vélo: { emoji: '🚲' },
  tennis: { emoji: '🎾' },
  surf: { emoji: '🏄' },
  apéro: { emoji: '🍷' },
  bateau: { emoji: '⛵' },
  running: { emoji: '🏃' },
  pêche: { emoji: '🎣' },
  yoga: { emoji: '🧘' },
  randonnée: { emoji: '🥾' },
  restaurants: { emoji: '🍽️' },
  animaux: { emoji: '🐾' },
};

export default function ProfileCard({ profile, matchScore, totalPoints }: ProfileCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const status = profile.status ? statusConfig[profile.status] : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const { isBlocked, blockUser, unblockUser } = useBlockedUsers();
  const blocked = isBlocked(profile.user_id);
  const { isOnline } = usePresence();
  const online = isOnline(profile.user_id);

  return (
    <div className="card-premium overflow-hidden group relative">
      {reportOpen && (
        <ReportModal
          targetType="profile"
          targetId={profile.id}
          targetUserId={profile.user_id}
          onClose={() => setReportOpen(false)}
        />
      )}

      {detailOpen && (
        <ProfileDetailModal profile={profile} matchScore={matchScore} onClose={() => setDetailOpen(false)} />
      )}

      {/* Photo */}
      <div className="relative aspect-[4/3] overflow-hidden bg-ocean-light cursor-pointer" onClick={() => setDetailOpen(true)}>
        {profile.photo_url ? (
          <img
            src={profile.photo_url}
            alt={profile.name || ''}
            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <span className="font-display text-6xl font-semibold text-primary/40">
              {avatarFallbackInitial(profile.name)}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

        {/* Rangée du haut : statut à gauche, menu + match empilés à droite (BUG FIX : ils se chevauchaient avant) */}
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-1.5 z-10">
          {status ? (
            <div className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium glass min-w-0 ${status.color}`}
              style={{ fontFamily: 'Jost, sans-serif' }}>
              <div className={`h-1.5 w-1.5 rounded-full ${status.dot} flex-shrink-0`} />
              <span className="truncate">{t(`statusLabels.${profile.status}`)}</span>
            </div>
          ) : <span />}

          <div className="flex flex-col items-end gap-1.5 flex-shrink-0 relative">
            <button aria-label={t('a11y.moreActions')}
              onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
              className="h-10 w-10 rounded-full glass flex items-center justify-center text-foreground hover:bg-white/90 transition-colors">
              <MoreVertical className="h-4 w-4" />
            </button>

            {matchScore !== undefined && matchScore > 0 && (
              <div className="glass rounded-full px-2 py-1 flex items-center gap-1 whitespace-nowrap">
                <Star className="h-3 w-3 text-gold fill-gold flex-shrink-0" />
                <span className="text-[10px] font-semibold text-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
                  {matchScore}%
                </span>
              </div>
            )}

            {menuOpen && (
              <div className="absolute top-9 right-0 bg-card rounded-xl shadow-lg border border-border/50 py-1 w-40 z-20"
                onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => { setReportOpen(true); setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-secondary flex items-center gap-2"
                  style={{ fontFamily: 'Jost, sans-serif' }}>
                  {t('profileCard.report')}
                </button>
                <button
                  onClick={() => { if (blocked) { unblockUser(profile.user_id); } else { blockUser(profile.user_id); } setMenuOpen(false); }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-secondary flex items-center gap-2 text-destructive"
                  style={{ fontFamily: 'Jost, sans-serif' }}>
                  {blocked ? t('profileCard.unblock') : t('profileCard.block')}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Name on photo */}
        <div className="absolute bottom-0 left-0 right-0 px-3 pb-2 sm:p-4">
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-white flex items-center gap-1.5" style={{ textShadow: '0 1px 8px rgba(0,0,0,0.4)' }}>
            <span className="flex min-w-0">
              <span className="truncate">{profile.name || t('profileCard.anonymous')}</span>
              {profile.age ? <span className="flex-shrink-0">, {profile.age}</span> : null}
            </span>
            {online && (
              <span className="inline-flex h-2.5 w-2.5 rounded-full bg-green-400 ring-2 ring-white/80 flex-shrink-0" title={t('profileCard.online')} />
            )}
            {profile.is_admin && <AdminBadge compact />}
            {profile.is_pro && <ProBadge compact />}
            {(profile.referral_count ?? 0) >= AMBASSADOR_REFERRAL_THRESHOLD && <AmbassadorBadge compact />}
            {isAvailableNow(profile) && <AvailableNowBadge compact />}
            <CommunityLevelBadge totalPoints={totalPoints ?? 0} compact />
          </h3>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 space-y-3">
        <div className="cursor-pointer space-y-3" onClick={() => setDetailOpen(true)}>
          {profile.bio && (
            <p className="text-sm text-muted-foreground line-clamp-2" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.6 }}>
              {profile.bio}
            </p>
          )}

          {/* Interests */}
          {profile.interests && profile.interests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {profile.interests.slice(0, 4).map((interest) => {
                const conf = interestConfig[interest];
                return (
                  <span key={interest} className="pill bg-secondary text-secondary-foreground">
                    {conf?.emoji || ''} {conf ? t(`interestOptions.${interest}`) : interest}
                  </span>
                );
              })}
              {profile.interests.length > 4 && (
                <span className="pill bg-muted text-muted-foreground">+{profile.interests.length - 4}</span>
              )}
            </div>
          )}
        </div>

        {/* Actions — BUG FIX : bouton Message sur sa propre ligne, réseaux sociaux en dessous, pour éviter que ça déborde sur les cartes étroites */}
        <div className="flex flex-col gap-2 pt-1">
          <button
            onClick={() => navigate(`/chat/${profile.user_id}`)}
            className="w-full btn-ocean flex items-center justify-center gap-2 py-2.5 text-sm">
            <MessageCircle className="h-4 w-4" />
            {t('profileCard.message')}
          </button>

          {(profile.instagram || profile.linkedin) && (
            <div className="flex gap-1.5 justify-center">
              {profile.instagram && (
                <a href={`https://instagram.com/${profile.instagram}`} target="_blank" rel="noopener noreferrer"
                  className="h-9 w-9 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center hover:shadow-lg transition-all hover:-translate-y-0.5 flex-shrink-0">
                  <Instagram className="h-4 w-4 text-white" />
                </a>
              )}
              {profile.linkedin && (
                <a href={`https://linkedin.com/in/${profile.linkedin}`} target="_blank" rel="noopener noreferrer"
                  className="h-9 w-9 rounded-full bg-blue-600 flex items-center justify-center hover:shadow-lg transition-all hover:-translate-y-0.5 flex-shrink-0">
                  <Linkedin className="h-4 w-4 text-white" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
