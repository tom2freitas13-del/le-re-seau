import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import MemberPicker from '@/components/MemberPicker';
import { addGroupMembers, type PickableMember } from '@/lib/groupMembers';

interface AddMembersModalProps {
  groupId: string;
  onClose: () => void;
  onAdded: (members: PickableMember[]) => void;
}

/** For the creator of a group: groups are by invitation (groups_by_invitation). */
export default function AddMembersModal({ groupId, onClose, onAdded }: AddMembersModalProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<PickableMember[]>([]);
  const [adding, setAdding] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);

  useEffect(() => {
    supabase.from('chat_group_members').select('user_id').eq('group_id', groupId)
      .then(({ data }) => setMemberIds((data ?? []).map(m => m.user_id)));
  }, [groupId]);

  const submit = async () => {
    setAdding(true);
    const added = await addGroupMembers(groupId, selected);
    setAdding(false);
    if (added.length < selected.length) toast.info(t('createGroupModal.someNotAdded'));
    if (added.length > 0) onAdded(added);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-members-title"
        className="bg-card rounded-3xl p-6 w-full max-w-sm space-y-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="add-members-title" className="font-display text-xl font-semibold flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" aria-hidden="true" /> {t('groupChat.addMembers')}
          </h2>
          <button onClick={onClose} aria-label={t('reportModal.close')} className="min-h-10 min-w-10 -mr-2 flex items-center justify-center text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <MemberPicker selected={selected} onChange={setSelected} excludeIds={memberIds} />
        <button onClick={submit} disabled={adding || selected.length === 0} className="btn-ocean w-full py-3.5 disabled:opacity-50">
          {t('groupChat.add')}
        </button>
      </div>
    </div>
  );
}
