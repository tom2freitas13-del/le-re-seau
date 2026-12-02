import { useCallback, useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { ArrowLeft, Send, LogOut, Mic, Square, UserPlus, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_PHOTO_SIZE_MB, pickAudioMimeType, uploadVoiceMessage, uploadPhoto } from '@/lib/attachments';
import { useMessageLikesAndReads } from '@/lib/useMessageLikesAndReads';
import MessagePeopleModal from '@/components/MessagePeopleModal';
import MessageLikeReadRow from '@/components/MessageLikeReadRow';
import { useLongPress } from '@/lib/useLongPress';
import { ReportButton } from '@/components/ReportModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import { AttachmentAudio, AttachmentImageLink } from '@/components/Attachment';
import { RemoveContentDialog } from '@/components/ModerationDialog';
import AddMembersModal from '@/components/AddMembersModal';
import type { PickableMember } from '@/lib/groupMembers';
import { formatMessageTime } from '@/lib/constants';
import { useTimeTick } from '@/lib/useTimeTick';

interface GroupMessage {
  id: string;
  group_id: string;
  sender_id: string;
  content: string;
  is_system?: boolean;
  attachment_url?: string | null;
  attachment_type?: 'audio' | 'image' | null;
  created_at: string;
}

export default function GroupChat() {
  const { t } = useTranslation();
  const { groupId } = useParams<{ groupId: string }>();
  const { user, isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  useTimeTick();
  const [group, setGroup] = useState<{ name: string; emoji: string | null; created_by: string } | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [senderNames, setSenderNames] = useState<Record<string, string>>({});
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [isMember, setIsMember] = useState(false);
  // Not in the group: it is entered through its activity, or by invitation.
  const [denied, setDenied] = useState<'activity' | 'invitation' | null>(null);
  const [addingMembers, setAddingMembers] = useState(false);
  const [linkedActivityId, setLinkedActivityId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const stopTypingTimeout = useRef<ReturnType<typeof setTimeout>>();
  const typingClearTimeouts = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const {
    likesByMessage, readsByMessage, loadForMessages, markMessagesRead, toggleLike,
    applyLikeInsert, applyLikeDelete, applyReadInsert,
  } = useMessageLikesAndReads('chat_group_message_likes', 'chat_group_message_reads');
  const [peopleModal, setPeopleModal] = useState<{ title: string; userIds: string[] } | null>(null);
  const [peopleModalData, setPeopleModalData] = useState<{ user_id: string; name: string | null; photo_url: string | null }[] | null>(null);
  const bindLongPress = useLongPress();

  const ensureSenderName = useCallback(async (senderId: string) => {
    setSenderNames(prev => {
      if (prev[senderId]) return prev;
      supabase.from('profiles').select('name').eq('user_id', senderId).single().then(({ data }) => {
        if (data) setSenderNames(p => ({ ...p, [senderId]: data.name || t('groupChat.defaultUser') }));
      });
      return prev;
    });
  }, [t]);

  const init = useCallback(async () => {
    if (!user || !groupId) return;
    const { data: g } = await supabase.from('chat_groups').select('name, emoji, created_by').eq('id', groupId).maybeSingle();
    if (g) setGroup(g);

    const { data: linkedActivity } = await supabase.from('activities').select('id').eq('group_id', groupId).maybeSingle();
    if (linkedActivity) setLinkedActivityId(linkedActivity.id);

    const { data: membership } = await supabase.from('chat_group_members').select('id').eq('group_id', groupId).eq('user_id', user.id).maybeSingle();
    if (!membership) {
      setDenied(linkedActivity ? 'activity' : 'invitation');
      return;
    }
    setIsMember(true);

    const { data: msgs } = await supabase.from('chat_group_messages').select('*').eq('group_id', groupId).order('created_at', { ascending: true });
    if (msgs) {
      setMessages(msgs);
      const uniqueSenders = Array.from(new Set(msgs.map(m => m.sender_id)));
      uniqueSenders.forEach(ensureSenderName);
      await loadForMessages(msgs.map(m => m.id));
      markMessagesRead(msgs.filter(m => !m.is_system && m.sender_id !== user.id).map(m => m.id));
    }
  }, [user, groupId, ensureSenderName, loadForMessages, markMessagesRead]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !groupId) { navigate('/auth'); return; }
    init();

    const channel = supabase
      .channel(`group-${groupId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_group_messages', filter: `group_id=eq.${groupId}` }, (payload) => {
        const m = payload.new as GroupMessage;
        setMessages(prev => [...prev, m]);
        ensureSenderName(m.sender_id);
        if (!m.is_system && m.sender_id !== user.id) markMessagesRead([m.id]);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_group_message_likes' }, (payload) => {
        const { message_id, user_id } = payload.new as { message_id: string; user_id: string };
        applyLikeInsert(message_id, user_id);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_group_message_likes' }, (payload) => {
        const { message_id, user_id } = payload.old as { message_id: string; user_id: string };
        applyLikeDelete(message_id, user_id);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_group_message_reads' }, (payload) => {
        const { message_id, viewer_id } = payload.new as { message_id: string; viewer_id: string };
        applyReadInsert(message_id, viewer_id);
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload?.userId || payload.userId === user.id) return;
        ensureSenderName(payload.userId);
        clearTimeout(typingClearTimeouts.current[payload.userId]);
        if (payload.typing) {
          setTypingUsers(prev => new Set(prev).add(payload.userId));
          typingClearTimeouts.current[payload.userId] = setTimeout(() => {
            setTypingUsers(prev => { const s = new Set(prev); s.delete(payload.userId); return s; });
          }, 4000);
        } else {
          setTypingUsers(prev => { const s = new Set(prev); s.delete(payload.userId); return s; });
        }
      })
      .subscribe();

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [user, groupId, authLoading, navigate, init, ensureSenderName, markMessagesRead, applyLikeInsert, applyLikeDelete, applyReadInsert]);

  // Marque le groupe comme lu à l'entrée et à la sortie, pour que le badge
  // de non-lus se remette bien à zéro.
  useEffect(() => {
    if (!user || !groupId || !isMember) return;
    const markAsRead = () => {
      supabase.from('group_reads').upsert({ user_id: user.id, group_id: groupId, last_read_at: new Date().toISOString() }, { onConflict: 'user_id,group_id' }).then();
    };
    markAsRead();
    return markAsRead;
  }, [user, groupId, isMember]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const handleDeleteMessage = async (messageId: string) => {
    if (!user) return;
    setDeletingMessage(true);
    // Pas de filtre .eq('sender_id', ...) ici : un admin doit pouvoir
    // supprimer le message de quelqu'un d'autre (modération). La policy RLS
    // (041) reste la vraie barrière de sécurité (auteur ou admin uniquement).
    const { error } = await supabase.from('chat_group_messages').delete().eq('id', messageId);
    setDeletingMessage(false);
    setConfirmDeleteId(null);
    if (error) { toast.error(t('groupChat.deleteMessageError')); return; }
    setMessages(prev => prev.filter(m => m.id !== messageId));
  };

  const openPeopleModal = async (title: string, userIds: string[]) => {
    setPeopleModal({ title, userIds });
    setPeopleModalData(null);
    if (userIds.length === 0) { setPeopleModalData([]); return; }
    const { data } = await supabase.from('profiles').select('user_id, name, photo_url').in('user_id', userIds);
    setPeopleModalData(data || []);
  };

  const sendTyping = (typing: boolean) => {
    channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { userId: user?.id, typing } });
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    sendTyping(true);
    clearTimeout(stopTypingTimeout.current);
    stopTypingTimeout.current = setTimeout(() => sendTyping(false), 2000);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !groupId || !content.trim() || sending) return;
    setSending(true);
    const text = content.trim();
    setContent('');
    clearTimeout(stopTypingTimeout.current);
    sendTyping(false);
    const { error } = await supabase.from('chat_group_messages').insert({ group_id: groupId, sender_id: user.id, content: text });
    if (error) setContent(text);
    setSending(false);
  };

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(t('groupChat.micUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = pickAudioMimeType();
      const recorder = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        handleUploadVoice(new Blob(audioChunksRef.current, { type: mimeType }), mimeType);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      toast.error(t('groupChat.micPermissionError'));
    }
  };

  const handleStopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const handleUploadVoice = async (blob: Blob, mimeType: string) => {
    if (!user || !groupId) return;
    const url = await uploadVoiceMessage('chat-audio', user.id, blob, mimeType);
    if (!url) { toast.error(t('groupChat.voiceSendError')); return; }
    await supabase.from('chat_group_messages').insert({
      group_id: groupId, sender_id: user.id, content: t('groupChat.voiceMessageContent'), attachment_url: url, attachment_type: 'audio',
    });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !groupId) return;
    if (!file.type.startsWith('image/')) { toast.error(t('groupChat.photoTypeError')); return; }
    if (file.size > MAX_PHOTO_SIZE_MB * 1024 * 1024) { toast.error(t('groupChat.photoSizeError', { max: MAX_PHOTO_SIZE_MB })); return; }

    setUploadingPhoto(true);
    const url = await uploadPhoto('chat-images', user.id, file);
    if (!url) { toast.error(t('groupChat.photoSendError')); setUploadingPhoto(false); return; }
    await supabase.from('chat_group_messages').insert({
      group_id: groupId, sender_id: user.id, content: t('groupChat.photoContent'), attachment_url: url, attachment_type: 'image',
    });
    setUploadingPhoto(false);
  };

  const canAddMembers = !!user && group?.created_by === user.id && !linkedActivityId;

  const handleMembersAdded = async (added: PickableMember[]) => {
    if (!user || !groupId) return;
    const names = added.map(m => m.name || t('groupChat.defaultUser')).join(', ');
    await supabase.from('chat_group_messages').insert({
      group_id: groupId, sender_id: user.id, content: t('groupChat.membersAdded', { names }), is_system: true,
    });
  };

  const handleLeave = async () => {
    if (!user || !groupId) return;
    if (linkedActivityId) {
      // Groupe d'activité : quitter le groupe = quitter l'activité (le
      // message système et le retrait du groupe sont gérés par le trigger).
      await supabase.from('activity_participants').delete().eq('activity_id', linkedActivityId).eq('user_id', user.id);
      toast.success(t('groupChat.leftActivity'));
      navigate('/activities');
      return;
    }
    await supabase.from('chat_group_members').delete().eq('group_id', groupId).eq('user_id', user.id);
    toast.success(t('groupChat.leftGroup'));
    navigate('/discussions');
  };

  const handleBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/discussions'));

  if (authLoading) return null;

  if (denied) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-background">
        <p className="text-4xl mb-3">🔒</p>
        <h1 className="font-display text-xl font-semibold mb-2">{t(denied === 'activity' ? 'groupChat.accessRestrictedTitle' : 'groupChat.invitationTitle')}</h1>
        <p className="text-sm text-muted-foreground max-w-xs mb-6" style={{ fontFamily: 'Jost, sans-serif' }}>
          {t(denied === 'activity' ? 'groupChat.accessRestrictedMessage' : 'groupChat.invitationMessage')}
        </p>
        {denied === 'activity'
          ? <button onClick={() => navigate('/activities')} className="btn-ocean">{t('groupChat.viewActivities')}</button>
          : <button onClick={() => navigate('/discussions')} className="btn-ocean">{t('groupChat.backToDiscussions')}</button>}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <div className="sticky top-0 z-40 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button aria-label={t('a11y.back')} onClick={handleBack} className="text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="h-9 w-9 rounded-full bg-pine-light flex items-center justify-center text-lg flex-shrink-0">
              {group?.emoji || '💬'}
            </div>
            <h1 className="font-display text-lg font-semibold">{group?.name || t('groupChat.group')}</h1>
          </div>
          <div className="flex items-center">
            {canAddMembers && (
              <button onClick={() => setAddingMembers(true)} title={t('groupChat.addMembers')} aria-label={t('groupChat.addMembers')}
                className="min-h-10 min-w-10 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors">
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            <button onClick={handleLeave} title={t('groupChat.leaveGroup')} aria-label={t('groupChat.leaveGroup')}
              className="min-h-10 min-w-10 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors">
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto max-w-lg mx-auto w-full px-4 py-4 space-y-2">
        {messages.map(m => {
          if (m.is_system) {
            return (
              <div key={m.id} className="flex justify-center py-1">
                <span className="text-xs text-muted-foreground bg-secondary/60 rounded-full px-3 py-1" style={{ fontFamily: 'Jost, sans-serif' }}>
                  {m.content}
                </span>
              </div>
            );
          }
          const mine = m.sender_id === user?.id;
          const likedByMe = user ? (likesByMessage[m.id] || []).includes(user.id) : false;
          const likeCount = (likesByMessage[m.id] || []).length;
          const readCount = (readsByMessage[m.id] || []).length;
          return (
            <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <div className={`flex items-end gap-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                {!mine && (
                  <ReportButton
                    targetType="group_message"
                    targetId={m.id}
                    targetUserId={m.sender_id}
                    className="h-9 w-9 flex items-center justify-center text-muted-foreground/50 hover:text-destructive transition-colors flex-shrink-0 order-last"
                  />
                )}
                {m.attachment_type === 'audio' && m.attachment_url ? (
                  <div className={`max-w-[75%] rounded-2xl px-3 py-2 ${mine ? 'bg-primary' : 'bg-secondary'}`}
                    {...((mine || isAdmin) ? bindLongPress(() => setConfirmDeleteId(m.id)) : {})}>
                    {!mine && <p className="text-xs font-semibold opacity-70 mb-0.5">{senderNames[m.sender_id] || '...'}</p>}
                    <AttachmentAudio address={m.attachment_url} className="h-9 max-w-[220px]" />
                  </div>
                ) : m.attachment_type === 'image' && m.attachment_url ? (
                  <AttachmentImageLink address={m.attachment_url} alt={t('groupChat.sentPhoto')} imageClassName="max-h-64 w-auto object-cover"
                    className="block max-w-[75%] rounded-2xl overflow-hidden select-none"
                    {...((mine || isAdmin) ? bindLongPress(() => setConfirmDeleteId(m.id)) : {})} />
                ) : (
                  <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm select-none active:opacity-70 transition-opacity ${mine ? 'bg-primary text-white' : 'bg-secondary text-foreground'}`}
                    style={{ fontFamily: 'Jost, sans-serif' }}
                    {...((mine || isAdmin) ? bindLongPress(() => setConfirmDeleteId(m.id)) : {})}>
                    {!mine && (
                      <p className="text-xs font-semibold opacity-70 mb-0.5">{senderNames[m.sender_id] || '...'}</p>
                    )}
                    {m.content}
                  </div>
                )}
              </div>

              <MessageLikeReadRow
                likedByMe={likedByMe}
                likeCount={likeCount}
                readCount={readCount}
                onToggleLike={() => toggleLike(m.id)}
                onShowLikers={() => openPeopleModal(t('groupChat.likedBy'), likesByMessage[m.id] || [])}
                onShowViewers={() => openPeopleModal(t('groupChat.seenBy'), readsByMessage[m.id] || [])}
              />
              <span className="text-[10px] text-muted-foreground px-1 mt-0.5" style={{ fontFamily: 'Jost, sans-serif' }}>
                {formatMessageTime(m.created_at, t)}
              </span>
            </div>
          );
        })}
        {typingUsers.size > 0 && (
          <div className="flex flex-col gap-0.5">
            <p className="text-[11px] text-muted-foreground pl-1" style={{ fontFamily: 'Jost, sans-serif' }}>
              {t('groupChat.typing', { count: typingUsers.size, names: Array.from(typingUsers).map(id => senderNames[id] || '...').join(', ') })}
            </p>
            <div className="flex justify-start">
              <div className="bg-secondary rounded-2xl px-4 py-2.5 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSend} className="sticky bottom-0 bg-background border-t border-border/50 px-4 py-3 safe-area-bottom">
        <div className="max-w-lg mx-auto flex gap-2">
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoSelect} />
          {!isRecording && (
            <button type="button" onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto}
              className="h-11 w-11 rounded-full border border-border flex items-center justify-center flex-shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-50"
              title={t('groupChat.sendPhoto')}>
              <ImageIcon className="h-4 w-4" />
            </button>
          )}
          <input
            value={content}
            onChange={e => handleContentChange(e.target.value)}
            placeholder={t('groupChat.messagePlaceholder')}
            maxLength={2000}
            className="flex-1 px-4 py-3 rounded-full border border-border bg-background text-base outline-none focus:ring-2 focus:ring-primary/20"
            style={{ fontFamily: 'Jost, sans-serif' }}
          />
          {content.trim() ? (
            <button aria-label={t('a11y.send')} type="submit" disabled={sending}
              className="h-11 w-11 rounded-full bg-primary text-white flex items-center justify-center disabled:opacity-50 flex-shrink-0">
              <Send className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" onClick={isRecording ? handleStopRecording : handleStartRecording}
              className={`h-11 w-11 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${isRecording ? 'bg-destructive text-white animate-pulse' : 'bg-primary text-white'}`}
              title={isRecording ? t('groupChat.stopAndSend') : t('groupChat.voiceMessage')}>
              {isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
        </div>
      </form>

      {peopleModal && (
        <MessagePeopleModal
          title={peopleModal.title}
          people={peopleModalData}
          onClose={() => { setPeopleModal(null); setPeopleModalData(null); }}
        />
      )}

      {confirmDeleteId && (messages.find(m => m.id === confirmDeleteId)?.sender_id === user?.id ? (
        <ConfirmDialog
          message={t('groupChat.confirmDeleteMessage')}
          confirming={deletingMessage}
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={() => handleDeleteMessage(confirmDeleteId)}
        />
      ) : (
        <RemoveContentDialog type="group_message" id={confirmDeleteId}
          onRemoved={() => setMessages(prev => prev.filter(m => m.id !== confirmDeleteId))}
          onClose={() => setConfirmDeleteId(null)} />
      ))}
      {addingMembers && groupId && (
        <AddMembersModal groupId={groupId} onClose={() => setAddingMembers(false)} onAdded={handleMembersAdded} />
      )}
    </div>
  );
}
