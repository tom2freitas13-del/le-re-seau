import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { avatarFallbackInitial } from '@/lib/constants';
import type { PickableMember } from '@/lib/groupMembers';

interface MemberPickerProps {
  selected: PickableMember[];
  onChange: (members: PickableMember[]) => void;
  /** People not to propose (already in the group). */
  excludeIds?: string[];
}

/** Search members by name and pick several of them. */
export default function MemberPicker({ selected, onChange, excludeIds = [] }: MemberPickerProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickableMember[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!user || !q) { setResults(null); return; }
    let cancelled = false;
    setSearching(true);
    const handle = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles')
        .select('user_id, name, photo_url')
        .ilike('name', `${q}%`)
        .not('name', 'is', null)
        .neq('user_id', user.id)
        .limit(20);
      if (cancelled) return;
      setResults(data || []);
      setSearching(false);
    }, 300);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [query, user]);

  const pick = (p: PickableMember) => {
    onChange([...selected, p]);
    setQuery('');
  };

  const choices = (results ?? []).filter(p => !excludeIds.includes(p.user_id) && !selected.some(m => m.user_id === p.user_id));

  return (
    <div>
      <label htmlFor={inputId} className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>
        {t('createGroupModal.membersLabel')}
      </label>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selected.map(m => (
            <span key={m.user_id} className="pill bg-ocean-light text-primary flex items-center gap-1.5 pr-1.5">
              {m.name || t('groupChat.defaultUser')}
              <button type="button" onClick={() => onChange(selected.filter(x => x.user_id !== m.user_id))}
                aria-label={t('createGroupModal.removeMember', { name: m.name || t('groupChat.defaultUser') })}
                className="hover:text-destructive">
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        id={inputId}
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder={t('createGroupModal.membersSearchPlaceholder')}
        className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm outline-none focus:ring-2 focus:ring-primary/20"
        style={{ fontFamily: 'Jost, sans-serif' }}
      />

      {query.trim() && (
        <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl border border-border/50 divide-y divide-border/50">
          {searching ? (
            <p className="text-xs text-muted-foreground text-center py-3" style={{ fontFamily: 'Jost, sans-serif' }}>{t('groupChat.loading')}</p>
          ) : choices.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3" style={{ fontFamily: 'Jost, sans-serif' }}>{t('createGroupModal.noResults')}</p>
          ) : choices.map(p => (
            <button key={p.user_id} onClick={() => pick(p)} type="button"
              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-secondary text-left">
              <span className="h-7 w-7 rounded-full bg-ocean-light flex items-center justify-center flex-shrink-0 overflow-hidden" aria-hidden="true">
                {p.photo_url ? (
                  <img src={p.photo_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xs font-semibold text-primary">{avatarFallbackInitial(p.name)}</span>
                )}
              </span>
              <span className="text-sm" style={{ fontFamily: 'Jost, sans-serif' }}>{p.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
