import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { ArrowLeft, Flag, Trash2, Ban, ShieldOff, MessageCircle, Users, Hash, ShieldAlert } from 'lucide-react';
import type { Database } from '@/integrations/supabase/types';
import { formatMessageTime } from '@/lib/constants';
import { SALONS } from '@/lib/salons';
import { cn } from '@/lib/utils';
import { AttachmentAudio, AttachmentImageLink } from '@/components/Attachment';
import ModerationDialog, { RemoveContentDialog } from '@/components/ModerationDialog';
import { restoreMember, suspendMember } from '@/lib/moderation';

/**
 * Owner-only "Conversations" section of the moderation space, read-only.
 * Private and group conversations can only be opened while a report about them
 * is pending; opening is logged and the access closes once the report is
 * handled. Enforced by the database (migration report_scoped_conversation_access), not by this screen.
 */

type Tab = 'reported' | 'salons';
type Reported = Database['public']['Functions']['owner_reported_conversations']['Returns'][number];

interface ProfileLite {
  user_id: string;
  name: string | null;
  photo_url: string | null;
  is_banned: boolean;
}

type ActiveThread =
  | { kind: 'private'; a: string; b: string }
  | { kind: 'group'; id: string; name: string }
  | { kind: 'salon'; id: string };

export default function AdminConversationsPanel() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('reported');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reported, setReported] = useState<Reported[]>([]);
  const [names, setNames] = useState<Record<string, ProfileLite>>({});
  const [active, setActive] = useState<ActiveThread | null>(null);
  const [suspending, setSuspending] = useState<string | null>(null);

  const nameOf = useCallback(
    (uid: string) => names[uid]?.name || t('admin.defaultUser'),
    [names, t],
  );

  const mergeNames = useCallback(async (userIds: string[]) => {
    const missing = Array.from(new Set(userIds)).filter(Boolean);
    if (!missing.length) return;
    const { data } = await supabase
      .from('profiles')
      .select('user_id, name, photo_url, is_banned')
      .in('user_id', missing);
    if (data) setNames(prev => {
      const next = { ...prev };
      data.forEach(p => { next[p.user_id] = p; });
      return next;
    });
  }, []);

  // Also reloaded when a conversation is closed: the report may have been
  // handled in the meantime.
  useEffect(() => {
    if (active) return;
    let cancelled = false;
    setLoading(true);
    supabase.rpc('owner_reported_conversations').then(({ data, error }) => {
      if (cancelled) return;
      setLoadError(!!error);
      setReported(data ?? []);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [active]);

  const displayName = (name: string | null) => name || t('admin.defaultUser');

  const open = (r: Reported) => {
    if (r.scope === 'group_conversation') {
      if (r.group_id) setActive({ kind: 'group', id: r.group_id, name: r.group_name ?? '' });
      return;
    }
    if (!r.reported_id) return;
    // Names already known from the list: shown right away.
    const known = [[r.reporter_id, r.reporter_name], [r.reported_id, r.reported_name]] as const;
    setNames(prev => ({
      ...Object.fromEntries(known.map(([id, name]) => [id, { user_id: id, name, photo_url: null, is_banned: false }])),
      ...prev,
    }));
    mergeNames([r.reporter_id, r.reported_id]);
    setActive({ kind: 'private', a: r.reporter_id, b: r.reported_id });
  };

  const setBanned = (uid: string, banned: boolean) =>
    setNames(prev => ({ ...prev, [uid]: { ...(prev[uid] || { user_id: uid, name: null, photo_url: null, is_banned: false }), is_banned: banned } }));

  const toggleBan = async (uid: string) => {
    if (!names[uid]?.is_banned) { setSuspending(uid); return; }
    if (!await restoreMember(uid)) { toast.error(t('moderation.failed')); return; }
    setBanned(uid, false);
    toast.success(t('moderation.restored'));
  };

  if (active) {
    return (
      <>
        <ThreadViewer
          thread={active}
          nameOf={nameOf}
          bannedOf={uid => names[uid]?.is_banned ?? false}
          onToggleBan={toggleBan}
          onNeedNames={mergeNames}
          onBack={() => setActive(null)}
        />
        {suspending && (
          <ModerationDialog
            title={t('moderation.suspendTitle', { name: nameOf(suspending) })}
            confirmLabel={t('moderation.suspend')}
            onClose={() => setSuspending(null)}
            onConfirm={async (ground, explanation) => {
              const done = await suspendMember(suspending, { ground, explanation });
              if (!done) { toast.error(t('moderation.failed')); return false; }
              setBanned(suspending, true);
              toast.success(t('moderation.suspended'));
              return true;
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-destructive/5 border border-destructive/20 px-3 py-2.5 flex gap-2">
        <ShieldAlert className="h-4 w-4 text-destructive flex-shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.5 }}>
          {t('admin.convDisclaimer')}
        </p>
      </div>

      <div className="flex gap-2">
        {([
          { id: 'reported', labelKey: 'admin.convTabReported', Icon: Flag },
          { id: 'salons', labelKey: 'admin.convTabSalons', Icon: Hash },
        ] as const).map(({ id, labelKey, Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={cn('flex-1 rounded-full px-3 py-2 text-xs font-medium transition-all flex items-center justify-center gap-1.5',
              tab === id ? 'bg-primary text-white shadow-md shadow-primary/20' : 'bg-secondary text-muted-foreground')}
            style={{ fontFamily: 'Jost, sans-serif' }}>
            <Icon className="h-3.5 w-3.5" /> {t(labelKey)}
          </button>
        ))}
      </div>

      {tab === 'reported' ? (
        loading ? (
          <div className="space-y-3">{[1, 2].map(i => <div key={i} className="h-16 rounded-2xl bg-muted animate-pulse" />)}</div>
        ) : loadError ? (
          <p role="alert" className="text-center text-sm text-destructive py-10" style={{ fontFamily: 'Jost, sans-serif' }}>{t('admin.convLoadError')}</p>
        ) : reported.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-10" style={{ fontFamily: 'Jost, sans-serif' }}>{t('admin.convNoResults')}</p>
        ) : (
          <div className="space-y-2">
            {reported.map(r => (
              <button key={r.report_id} onClick={() => open(r)}
                className="card-premium p-4 w-full text-left flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-ocean-light flex items-center justify-center flex-shrink-0 text-primary/60">
                  {r.scope === 'group_conversation' ? <Users className="h-4 w-4" aria-hidden="true" /> : <MessageCircle className="h-4 w-4" aria-hidden="true" />}
                </div>
                <div className="flex-1 min-w-0" style={{ fontFamily: 'Jost, sans-serif' }}>
                  <h3 className="text-sm font-medium truncate">
                    {r.scope === 'group_conversation'
                      ? r.group_name
                      : <>{displayName(r.reporter_name)} <span className="text-muted-foreground">↔</span> {displayName(r.reported_name)}</>}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {t(`reportReasons.${r.reason}`)} · {t('admin.reportedBy')} {displayName(r.reporter_name)} · {formatMessageTime(r.reported_at, t)}
                  </p>
                  {r.details && <p className="text-xs text-muted-foreground mt-0.5 break-words">« {r.details} »</p>}
                </div>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-2">
          {SALONS.map(s => (
            <button key={s.id} onClick={() => setActive({ kind: 'salon', id: s.id })}
              className="card-premium p-4 w-full text-left flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-sand-light flex items-center justify-center flex-shrink-0 text-lg">{s.emoji}</div>
              <h3 className="flex-1 text-sm font-medium" style={{ fontFamily: 'Jost, sans-serif' }}>{t(`salons.${s.id}.label`)}</h3>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Lecteur de conversation — LECTURE SEULE (pas de champ de saisie).
// Actions de modération : supprimer un message, bannir un participant.
// ─────────────────────────────────────────────────────────────
interface ViewerMessage {
  id: string;
  author: string;
  content: string;
  attachment_url: string | null;
  attachment_type: 'audio' | 'image' | null;
  created_at: string;
}

function ThreadViewer({
  thread, nameOf, bannedOf, onToggleBan, onNeedNames, onBack,
}: {
  thread: ActiveThread;
  nameOf: (uid: string) => string;
  bannedOf: (uid: string) => boolean;
  onToggleBan: (uid: string) => void;
  onNeedNames: (ids: string[]) => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ViewerMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [accessError, setAccessError] = useState(false);

  const participants: string[] = thread.kind === 'private' ? [thread.a, thread.b] : [];

  const title = thread.kind === 'private'
    ? `${nameOf(thread.a)} ↔ ${nameOf(thread.b)}`
    : thread.kind === 'group'
      ? thread.name
      : t(`salons.${thread.id}.label`);

  const load = useCallback(async () => {
    setLoading(true);
    setAccessError(false);
    let rows: ViewerMessage[] = [];

    // Logged before reading anything: no log entry, no content shown.
    const { error: logError } = await supabase.rpc('log_moderation_access', {
      p_scope: thread.kind === 'private' ? 'private_conversation' : thread.kind === 'group' ? 'group_conversation' : 'salon',
      p_subject_a: thread.kind === 'private' ? thread.a : null,
      p_subject_b: thread.kind === 'private' ? thread.b : null,
      p_group_id: thread.kind === 'group' ? thread.id : null,
      p_salon: thread.kind === 'salon' ? thread.id : null,
    });
    if (logError) { setAccessError(true); setLoading(false); return; }

    if (thread.kind === 'private') {
      const { data } = await supabase
        .from('messages')
        .select('id, sender_id, content, attachment_url, attachment_type, created_at')
        .or(`and(sender_id.eq.${thread.a},receiver_id.eq.${thread.b}),and(sender_id.eq.${thread.b},receiver_id.eq.${thread.a})`)
        .order('created_at', { ascending: true });
      rows = (data || []).map(m => ({ ...m, author: m.sender_id }));
    } else if (thread.kind === 'group') {
      const { data } = await supabase
        .from('chat_group_messages')
        .select('id, sender_id, content, attachment_url, attachment_type, created_at')
        .eq('group_id', thread.id)
        .order('created_at', { ascending: true });
      rows = (data || []).map(m => ({ ...m, author: m.sender_id }));
    } else {
      const { data } = await supabase
        .from('salon_messages')
        .select('id, user_id, content, attachment_url, attachment_type, created_at')
        .eq('salon', thread.id)
        .order('created_at', { ascending: true });
      rows = (data || []).map(m => ({ ...m, author: m.user_id }));
    }

    setMessages(rows);
    await onNeedNames(rows.map(r => r.author));
    setLoading(false);
  }, [thread, onNeedNames]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label={t('admin.convBack')} className="min-h-10 min-w-10 flex items-center justify-center -ml-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h3 className="font-display text-lg font-semibold truncate flex-1">{title}</h3>
      </div>

      {participants.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {participants.map(uid => (
            <button key={uid} onClick={() => onToggleBan(uid)}
              className={cn('flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-full',
                bannedOf(uid) ? 'bg-secondary text-muted-foreground' : 'bg-destructive/10 text-destructive')}>
              {bannedOf(uid) ? <ShieldOff className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
              {bannedOf(uid) ? t('admin.convUnban', { name: nameOf(uid) }) : t('admin.convBan', { name: nameOf(uid) })}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">{[1, 2, 3, 4].map(i => <div key={i} className="h-12 rounded-xl bg-muted animate-pulse" />)}</div>
      ) : accessError ? (
        <p role="alert" className="text-center text-sm text-destructive py-10" style={{ fontFamily: 'Jost, sans-serif' }}>{t('admin.convAccessError')}</p>
      ) : messages.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground py-10" style={{ fontFamily: 'Jost, sans-serif' }}>{t('admin.convEmpty')}</p>
      ) : (
        <div className="space-y-2">
          {messages.map(m => (
            <div key={m.id} className="card-premium p-3 flex gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 mb-0.5">
                  <span className="text-xs font-semibold" style={{ fontFamily: 'Jost, sans-serif' }}>{nameOf(m.author)}</span>
                  {bannedOf(m.author) && <span className="pill bg-destructive/10 text-destructive text-[10px]">{t('admin.banned')}</span>}
                  <span className="text-[10px] text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{formatMessageTime(m.created_at, t)}</span>
                </div>
                {m.attachment_type === 'image' && m.attachment_url ? (
                  <AttachmentImageLink address={m.attachment_url} alt={t('moderation.content.message')} imageClassName="max-h-48 rounded-lg" />
                ) : m.attachment_type === 'audio' && m.attachment_url ? (
                  <AttachmentAudio address={m.attachment_url} className="h-9 max-w-[220px]" />
                ) : (
                  <p className="text-sm break-words" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.5 }}>{m.content}</p>
                )}
              </div>
              <button onClick={() => setConfirmDeleteId(m.id)}
                className="h-8 w-8 flex items-center justify-center text-muted-foreground/50 hover:text-destructive transition-colors flex-shrink-0"
                title={t('admin.convDeleteMessage')}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {confirmDeleteId && (
        <RemoveContentDialog
          type={thread.kind === 'private' ? 'message' : thread.kind === 'group' ? 'group_message' : 'salon_message'}
          id={confirmDeleteId}
          onRemoved={() => setMessages(prev => prev.filter(m => m.id !== confirmDeleteId))}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  );
}
