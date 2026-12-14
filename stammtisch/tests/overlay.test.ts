import { describe, expect, it } from 'vitest';
import { applyPending } from '../src/lib/overlay';
import type { QueuedOp } from '../src/lib/queue';
import { emptySnapshot } from '../src/lib/types';
import { ALICE, idea } from './fixtures';

const at = '2026-10-03T10:00:00Z';
const op = (rpc: QueuedOp['rpc'], args: Record<string, unknown>): QueuedOp => ({ id: `${rpc}-1`, rpc, args, createdAt: at, attempts: 0, summary: '' });

describe('Anzeige noch nicht gesendeter Eingaben', () => {
  it('zeigt eine neue Karte sofort an und markiert sie als ausstehend', () => {
    const view = applyPending(emptySnapshot(), [op('create_idea', { p_id: 'n1', p_title: 'Neu', p_body: 'x', p_x: 10, p_y: 20 })], ALICE);
    expect(view.data.ideas.map((item) => item.title)).toEqual(['Neu']);
    expect(view.data.positions).toEqual([expect.objectContaining({ idea_id: 'n1', x: 10, y: 20 })]);
    expect(view.pendingIds.has('n1')).toBe(true);
  });

  it('lässt den Serverstand unverändert', () => {
    const data = { ...emptySnapshot(), ideas: [idea()] };
    const view = applyPending(data, [op('delete_item', { p_kind: 'idea', p_id: 'idea-1' })], ALICE);
    expect(view.data.ideas[0]?.deleted_at).toBe(at);
    expect(data.ideas[0]?.deleted_at).toBeNull();
  });

  it('legt keine doppelte Verknüpfung an', () => {
    const args = { p_id: 'l1', p_source_id: 'a', p_target_id: 'b', p_label: null };
    const view = applyPending(emptySnapshot(), [op('create_link', args), { ...op('create_link', { ...args, p_id: 'l2' }), id: 'x' }], ALICE);
    expect(view.data.links).toHaveLength(1);
  });

  it('schaltet den eigenen Daumen um', () => {
    const view = applyPending(emptySnapshot(), [op('set_reaction', { p_idea_id: 'idea-1', p_contribution_id: null, p_active: true })], ALICE);
    expect(view.data.reactions).toEqual([expect.objectContaining({ member_id: ALICE, idea_id: 'idea-1', active: true })]);
  });

  it('ohne Anmeldung bleibt alles wie auf dem Server', () => {
    const data = emptySnapshot();
    expect(applyPending(data, [op('create_idea', { p_id: 'n1', p_title: 'x', p_body: '' })], null).data).toBe(data);
  });
});

describe('Anzeige ausstehender Eingaben der neuen Funktionen', () => {
  it('zeigt eine Folgekarte samt „baut auf“-Verknüpfung und Schlagwörtern', () => {
    const view = applyPending(emptySnapshot(), [op('create_idea', { p_id: 'f', p_title: 'Weiter', p_body: '', p_parent_id: 'idea-1', p_tags: ['ki'] })], ALICE);
    expect(view.data.ideas[0]).toMatchObject({ parent_id: 'idea-1', tags: ['ki'] });
    expect(view.data.links[0]).toMatchObject({ source_id: 'f', target_id: 'idea-1', label: 'baut auf' });
  });

  it('zeigt Nachrichten, Bearbeitungen und Reaktionen sofort', () => {
    const view = applyPending(emptySnapshot(), [
      op('send_message', { p_id: 'm', p_idea_id: null, p_contribution_id: null, p_body: 'Hallo', p_mentions: ['x'] }),
      { ...op('edit_message', { p_id: 'm', p_body: 'Hallo zusammen', p_mentions: [], p_expected_version: 1 }), id: 'e' },
      { ...op('set_message_reaction', { p_message_id: 'm', p_emoji: '🍻', p_active: true }), id: 'r' },
      { ...op('set_message_reaction', { p_message_id: 'm', p_emoji: '🍻', p_active: false }), id: 'r2' },
    ], ALICE);
    expect(view.data.messages[0]).toMatchObject({ body: 'Hallo zusammen', mentions: [] });
    expect(view.data.messages[0]?.edited_at).toBe(at);
    expect(view.data.messageReactions).toEqual([expect.objectContaining({ emoji: '🍻', active: false })]);
    expect(view.pendingIds.has('m')).toBe(true);
  });

  it('zeigt angebotene Slots und Slot-Daumen', () => {
    const view = applyPending(emptySnapshot(), [
      op('add_slot', { p_id: 's', p_meeting_id: 'meeting-1', p_title: 'RAG', p_duration_minutes: 10 }),
      { ...op('set_reaction', { p_idea_id: null, p_contribution_id: null, p_slot_id: 's', p_active: true }), id: 't' },
    ], ALICE);
    expect(view.data.slots[0]).toMatchObject({ title: 'RAG', duration_minutes: 10, position: null });
    expect(view.data.reactions[0]).toMatchObject({ slot_id: 's', active: true });
  });
});
