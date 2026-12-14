import { describe, expect, it } from 'vitest';
import { ancestors, countNodes, descendants } from '../src/lib/lineage';
import { applyMention, extractMentions, findUrls, mentionQuery, segmentText, suggestMembers } from '../src/lib/mentions';
import { countNovel, novelty, unreadCount, visitBaseline } from '../src/lib/news';
import { canBranch, canOfferSlot, canPinQuestion, canReorderSlots } from '../src/lib/permissions';
import { moveSlot, orderSlots, schedule } from '../src/lib/slots';
import { collectTags, matchesTags, normalizeTags, parseTags, tagColor, TAG_PALETTE } from '../src/lib/tags';
import { ALICE, BOB, MOD, idea, meeting, member, message, reaction, slot } from './fixtures';

const members = [member(ALICE, 'Alice'), member(BOB, 'Bob Meier'), member(MOD, 'Bob')];

describe('Erwähnungen', () => {
  it('erkennt Namen mit Leerzeichen und nimmt den längsten passenden', () => {
    expect(extractMentions('Hallo @Bob Meier und @bob, schau mal', members)).toEqual([BOB, MOD]);
  });

  it('ignoriert E-Mail-Adressen und unbekannte Namen, keine Doppelten', () => {
    expect(extractMentions('mail an info@alice.de und @Zoe, @Alice @alice', members)).toEqual([ALICE]);
  });

  it('erkennt nur ganze Namen', () => {
    expect(extractMentions('@Bobby kommt', members)).toEqual([]);
    expect(extractMentions('(@Alice)', members)).toEqual([ALICE]);
  });

  it('liefert die Suchanfrage hinter dem @ und Vorschläge ohne mich', () => {
    expect(mentionQuery('Hallo @Bo', 9)).toEqual({ start: 6, query: 'Bo' });
    expect(mentionQuery('mail@bo', 7)).toBeNull();
    expect(suggestMembers(members, 'bo', MOD).map((entry) => entry.display_name)).toEqual(['Bob Meier']);
  });

  it('fügt den gewählten Namen ein und setzt den Cursor dahinter', () => {
    expect(applyMention('Hallo @Bo!', 6, 9, 'Bob Meier')).toEqual({ text: 'Hallo @Bob Meier !', caret: 17 });
  });

  it('zerlegt Text in Erwähnungen, Links und Text', () => {
    const segments = segmentText('Siehe https://example.org/a?b=1. @Alice', members);
    expect(segments.map((segment) => segment.kind)).toEqual(['text', 'link', 'text', 'mention']);
    expect(segments[1]).toMatchObject({ href: 'https://example.org/a?b=1' });
    expect(findUrls('a https://x.de b https://x.de, c http://y.org/p)')).toEqual(['https://x.de', 'http://y.org/p']);
  });
});

describe('Schlagwörter', () => {
  it('vereinheitlicht wie die Datenbank (klein, ohne #, ohne Doppelte, höchstens 6)', () => {
    expect(parseTags('#KI, Radweg ,ki;; öffentlicher Raum')).toEqual(['ki', 'radweg', 'öffentlicher raum']);
    expect(normalizeTags(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toHaveLength(6);
    expect(normalizeTags(['x'.repeat(30)])[0]).toHaveLength(24);
  });

  it('zählt Schlagwörter ohne gelöschte und filtert mit ODER', () => {
    const items = [idea({ tags: ['ki', 'stadt'] }), idea({ tags: ['ki'] }), idea({ tags: ['alt'], deleted_at: '2026-10-02T00:00:00Z' })];
    expect(collectTags(items)).toEqual([{ tag: 'ki', count: 2 }, { tag: 'stadt', count: 1 }]);
    expect(matchesTags(items[1]!, ['stadt', 'ki'])).toBe(true);
    expect(matchesTags(items[1]!, ['stadt'])).toBe(false);
    expect(matchesTags(items[1]!, [])).toBe(true);
  });

  it('gibt jedem Schlagwort dauerhaft dieselbe Farbe aus der warmen Palette', () => {
    expect(tagColor('ki')).toBe(tagColor('ki'));
    expect(TAG_PALETTE).toContain(tagColor('radweg'));
  });
});

describe('Stammbaum', () => {
  const tree = [
    idea({ id: 'a' }),
    idea({ id: 'b', parent_id: 'a', created_at: '2026-10-02T00:00:00Z' }),
    idea({ id: 'c', parent_id: 'b', created_at: '2026-10-03T00:00:00Z' }),
    idea({ id: 'd', parent_id: 'a', created_at: '2026-10-01T12:00:00Z' }),
    idea({ id: 'x', parent_id: 'a', deleted_at: '2026-10-04T00:00:00Z' }),
  ];

  it('liefert die Vorfahren, direkte Ausgangskarte zuerst', () => {
    expect(ancestors(tree, 'c').map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(ancestors(tree, 'a')).toEqual([]);
  });

  it('liefert Nachfahren als Baum ohne gelöschte, älteste zuerst', () => {
    const nodes = descendants(tree, 'a');
    expect(nodes.map((node) => node.idea.id)).toEqual(['d', 'b']);
    expect(nodes[1]!.children.map((node) => node.idea.id)).toEqual(['c']);
    expect(countNodes(nodes)).toBe(3);
  });

  it('übersteht Kreise in fehlerhaften Daten', () => {
    const loop = [idea({ id: 'p', parent_id: 'q' }), idea({ id: 'q', parent_id: 'p' })];
    expect(ancestors(loop, 'p').map((entry) => entry.id)).toEqual(['q']);
    expect(countNodes(descendants(loop, 'p'))).toBe(1);
  });
});

describe('Neu seit dem letzten Besuch', () => {
  const since = '2026-10-10T00:00:00Z';

  it('markiert Neues und Geändertes von anderen, nie Eigenes', () => {
    expect(novelty(idea({ author_id: BOB, created_at: '2026-10-11T00:00:00Z' }), since, ALICE)).toBe('neu');
    expect(novelty(idea({ author_id: BOB, updated_at: '2026-10-11T00:00:00Z' }), since, ALICE)).toBe('geaendert');
    expect(novelty(idea({ author_id: ALICE, created_at: '2026-10-11T00:00:00Z' }), since, ALICE)).toBeNull();
    expect(novelty(idea({ author_id: BOB, created_at: '2026-10-11T00:00:00Z' }), null, ALICE)).toBeNull();
    expect(countNovel([message({ author_id: BOB, edited_at: '2026-10-12T00:00:00Z' })], since, ALICE)).toBe(1);
  });

  it('zählt ungelesene Nachrichten anderer', () => {
    const messages = [message({ id: '1', author_id: BOB, created_at: '2026-10-11T00:00:00Z' }), message({ id: '2', author_id: ALICE, created_at: '2026-10-11T00:00:00Z' }),
      message({ id: '3', author_id: BOB, created_at: '2026-10-09T00:00:00Z' }), message({ id: '4', author_id: BOB, created_at: '2026-10-11T00:00:00Z', deleted_at: '2026-10-12T00:00:00Z' })];
    expect(unreadCount(messages, since, ALICE)).toBe(1);
    expect(unreadCount(messages, null, ALICE)).toBe(2);
  });

  it('nimmt den späteren Besuch von Gerät und Server', () => {
    expect(visitBaseline('2026-10-01T00:00:00Z', '2026-10-05T00:00:00Z')).toBe('2026-10-05T00:00:00Z');
    expect(visitBaseline(null, '2026-10-05T00:00:00Z')).toBe('2026-10-05T00:00:00Z');
    expect(visitBaseline('2026-10-01T00:00:00Z', null)).toBe('2026-10-01T00:00:00Z');
  });
});

describe('Slots', () => {
  const slots = [
    slot({ id: 'a', created_at: '2026-10-01T00:00:00Z' }),
    slot({ id: 'b', created_at: '2026-10-02T00:00:00Z' }),
    slot({ id: 'c', position: 1, duration_minutes: 5 }),
    slot({ id: 'd', deleted_at: '2026-10-03T00:00:00Z' }),
  ];

  it('ordnet: festgelegte Reihenfolge, dann Daumen, dann Eingang', () => {
    const reactions = [reaction({ slot_id: 'b' })];
    expect(orderSlots(slots, reactions).map((entry) => entry.id)).toEqual(['c', 'b', 'a']);
  });

  it('verschiebt um eine Stelle und rechnet den Zeitplan', () => {
    expect(moveSlot(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveSlot(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    const plan = schedule(orderSlots(slots, []));
    expect(plan.totalMinutes).toBe(25);
    expect(plan.offsets.get('a')).toBe(5);
  });
});

describe('Rechte der neuen Funktionen', () => {
  const memberActor = { memberId: ALICE, role: 'member' as const };
  const modActor = { memberId: MOD, role: 'moderator' as const };

  it('Slots anbieten alle, Reihenfolge nur Moderator, nur bei offenem Termin', () => {
    expect(canOfferSlot(meeting(), memberActor)).toBe(true);
    expect(canReorderSlots(meeting(), memberActor)).toBe(false);
    expect(canReorderSlots(meeting(), modActor)).toBe(true);
    expect(canReorderSlots(meeting({ status: 'archived' }), modActor)).toBe(false);
    expect(canOfferSlot(meeting({ status: 'archived' }), memberActor)).toBe(false);
  });

  it('Frage der Woche nur Moderator, Weiterentwickeln alle', () => {
    expect(canPinQuestion(memberActor)).toBe(false);
    expect(canPinQuestion(modActor)).toBe(true);
    expect(canBranch(idea({ author_id: BOB }), memberActor)).toBe(true);
    expect(canBranch(idea({ deleted_at: '2026-10-01T00:00:00Z' }), memberActor)).toBe(false);
  });
});

describe('Konfiguration', () => {
  it('liest Schnittstelle, Schlüssel und optionalen VAPID-Schlüssel', async () => {
    const { loadConfig, ConfigError } = await import('../src/lib/config');
    const base = { VITE_SUPABASE_URL: 'https://daten.example.org', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' } as ImportMetaEnv;
    expect(loadConfig(base)).toMatchObject({ pollMs: 20000, vapidPublicKey: '' });
    expect(loadConfig({ ...base, VITE_VAPID_PUBLIC_KEY: `B${'a'.repeat(86)}` }).vapidPublicKey).toHaveLength(87);
    expect(() => loadConfig({ ...base, VITE_VAPID_PUBLIC_KEY: 'zu-kurz' })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, VITE_SUPABASE_URL: 'abc' })).toThrow(ConfigError);
  });
});
