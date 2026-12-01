import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import { canAppeal } from '@/lib/moderation';
import { RemoveContentDialog } from './ModerationDialog';
import ModerationDecisions from './ModerationDecisions';
import AppealsPanel from './AppealsPanel';
import BannedScreen from './BannedScreen';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));

const rpc = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0]);

const DECISION = {
  id: 'd1', kind: 'account_suspended', ground: 'harcelement', explanation: 'Insultes répétées.', content_type: null, content_excerpt: null,
  created_at: new Date().toISOString(), lifted_at: null, appeal_text: null, appealed_at: null, appeal_status: null, appeal_answer: null, appeal_answered_at: null,
};

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
});

describe('removing someone else’s content', () => {
  const open = (onRemoved = vi.fn(), onClose = vi.fn(), outside = vi.fn()) => {
    render(<div onClick={outside}><RemoveContentDialog type="forum_post" id="p1" reportId="r1" onRemoved={onRemoved} onClose={onClose} /></div>);
    return { onRemoved, onClose, outside };
  };

  it('asks for the rule and an explanation first', async () => {
    const { onRemoved } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(await screen.findByText('Choisis la règle concernée.')).toBeInTheDocument();
    expect(screen.getByText(/10 caractères au moins/)).toBeInTheDocument();
    expect(rpc('moderate_remove')).toEqual([]);
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it('records the decision, then removes the content from the screen', async () => {
    const { onRemoved, onClose } = open();
    fireEvent.change(screen.getByLabelText('Règle concernée'), { target: { value: 'spam' } });
    fireEvent.change(screen.getByLabelText('Ce qui s\'est passé'), { target: { value: '  Publicité répétée.  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(onRemoved).toHaveBeenCalled());
    expect(rpc('moderate_remove')).toEqual([{ ttype: 'forum_post', tid: 'p1', ground: 'spam', explanation: 'Publicité répétée.', report: 'r1' }]);
    expect(onClose).toHaveBeenCalled();
  });

  it('stays open when the database refuses', async () => {
    sb.responses['rpc:moderate_remove'] = { data: null, error: { message: 'no' } };
    const { onRemoved, onClose } = open();
    fireEvent.change(screen.getByLabelText('Règle concernée'), { target: { value: 'spam' } });
    fireEvent.change(screen.getByLabelText('Ce qui s\'est passé'), { target: { value: 'Publicité répétée.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(rpc('moderate_remove')).toHaveLength(1));
    expect(onRemoved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not leak clicks to the sheet it was opened from', () => {
    const { outside } = open();
    fireEvent.click(screen.getByText('Retirer ce contenu'));
    expect(outside).not.toHaveBeenCalled();
  });
});

describe('what the member sees', () => {
  it('shows the rule, the reason, and sends an objection', async () => {
    sb.responses['rpc:my_moderation_decisions'] = { data: [{ ...DECISION, kind: 'content_removed', content_type: 'forum_post', content_excerpt: 'mon texte' }], error: null };
    render(<ModerationDecisions />);
    expect(await screen.findByText('Insultes répétées.')).toBeInTheDocument();
    expect(screen.getByText('Harcèlement, insultes ou propos haineux')).toBeInTheDocument();
    expect(screen.getByText(/mon texte/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Contester cette décision' }));
    fireEvent.change(screen.getByLabelText('Pourquoi contestes-tu ?'), { target: { value: 'Ce n’était pas une insulte.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => expect(rpc('appeal_moderation_decision')).toEqual([{ decision: 'd1', message: 'Ce n’était pas une insulte.' }]));
  });

  it('shows the answer instead of the form once contested', async () => {
    sb.responses['rpc:my_moderation_decisions'] = { data: [{ ...DECISION, appealed_at: DECISION.created_at, appeal_status: 'upheld', appeal_answer: 'Après relecture, non.' }], error: null };
    render(<ModerationDecisions />);
    expect(await screen.findByText('Après relecture, non.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Contester/ })).not.toBeInTheDocument();
  });

  it('says when decisions could not be loaded, never that there are none', async () => {
    sb.responses['rpc:my_moderation_decisions'] = { data: null, error: { message: 'x' } };
    render(<ModerationDecisions />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expect(screen.queryByText(/Aucune décision/)).not.toBeInTheDocument();
  });

  it('a suspended member sees why on the blocking screen, but not past decisions', async () => {
    sb.responses['rpc:my_moderation_decisions'] = { data: [DECISION, { ...DECISION, id: 'd0', explanation: 'Ancienne affaire.', lifted_at: DECISION.created_at }], error: null };
    render(<MemoryRouter><BannedScreen /></MemoryRouter>);
    expect(await screen.findByText('Insultes répétées.')).toBeInTheDocument();
    expect(screen.queryByText('Ancienne affaire.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Contester cette décision' })).toBeInTheDocument();
  });

  it.each([[null, '2026-11-01', true], [null, '2026-05-01', false], ['2026-11-02', '2026-11-01', false]])('appealed %s, decided %s: can contest %s', (appealed_at, created_at, expected) => {
    expect(canAppeal({ appealed_at, created_at }, new Date('2026-12-01'))).toBe(expected);
  });
});

describe('contested decisions for admins', () => {
  const APPEAL = { ...DECISION, user_id: 'u1', user_name: 'Bob', appeal_text: 'Je conteste.', appealed_at: DECISION.created_at, decided_by_name: 'Hector', can_answer: true };

  it('needs a written answer', async () => {
    sb.responses['rpc:admin_pending_appeals'] = { data: [APPEAL], error: null };
    render(<AppealsPanel />);
    const card = (await screen.findByText('Je conteste.')).closest('article')!;
    fireEvent.click(within(card).getByRole('button', { name: 'Maintenir la décision' }));
    expect(rpc('answer_moderation_appeal')).toEqual([]);
    fireEvent.change(within(card).getByLabelText('Réponse envoyée au membre'), { target: { value: 'Nous levons la suspension.' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Annuler et lever la suspension' }));
    await waitFor(() => expect(rpc('answer_moderation_appeal')).toEqual([{ decision: 'd1', overturn: true, answer: 'Nous levons la suspension.' }]));
  });

  it('is left to another admin than the one who decided', async () => {
    sb.responses['rpc:admin_pending_appeals'] = { data: [{ ...APPEAL, can_answer: false }], error: null };
    render(<AppealsPanel />);
    expect(await screen.findByText(/un autre admin doit répondre/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
