import { beforeAll, describe, expect, it } from 'vitest';
import { chatJson, chatMarkdown, fileStamp, ideasJson, ideasMarkdown } from '../src/lib/export';
import { buildNetworkSvg, escapeXml, titleLines } from '../src/lib/network-svg';
import { sprache } from '../src/lib/i18n.svelte';
import { toPdfText, wrapText } from '../src/lib/pdf-text';
import { buildProtocol, protocolLines, protocolMarkdown, protocolWindow } from '../src/lib/protocol';
import { emptySnapshot, type Snapshot } from '../src/lib/types';
import { ALICE, BOB, contribution, idea, meeting, message, messageReaction, reaction, slot } from './fixtures';

beforeAll(() => sprache.setze('de'));

const names: Record<string, string> = { [ALICE]: 'Alice', [BOB]: 'Bob' };
const name = (id: string | null) => names[id ?? ''] ?? 'Unbekannt';

function evening(): Snapshot {
  const data = emptySnapshot();
  data.meetings = [
    meeting({ id: 'm0', status: 'archived', starts_at: '2026-09-03T17:00:00Z', archived_at: '2026-09-04T00:00:00Z' }),
    meeting({ id: 'm1', status: 'archived', starts_at: '2026-10-01T17:00:00Z', archived_at: '2026-10-02T00:00:00Z', previous_meeting_id: 'm0', location: 'Hafen' }),
  ];
  data.contributions = [
    contribution({ id: 'c1', meeting_id: 'm1', title: 'Beamer', status: 'erledigt' }),
    contribution({ id: 'c2', meeting_id: 'm1', title: 'Lokale Modelle', status: 'uebertragen', tags: ['ki'], created_at: '2026-09-20T00:00:00Z' }),
    contribution({ id: 'c3', meeting_id: 'm1', title: 'Gelöscht', deleted_at: '2026-09-21T00:00:00Z' }),
    contribution({ id: 'c4', meeting_id: 'm0', title: 'Anderer Termin' }),
  ];
  data.reactions = [reaction({ id: 'r1', contribution_id: 'c2' }), reaction({ id: 'r2', member_id: BOB, contribution_id: 'c2' }), reaction({ id: 'r3', slot_id: 's2' })];
  data.slots = [slot({ id: 's1', meeting_id: 'm1', title: 'Agenten', position: 1 }), slot({ id: 's2', meeting_id: 'm1', title: 'RAG' })];
  data.ideas = [
    idea({ id: 'alt', created_at: '2026-09-01T00:00:00Z' }),
    idea({ id: 'neu', title: 'Neue Karte', author_id: BOB, created_at: '2026-09-15T00:00:00Z' }),
    idea({ id: 'danach', created_at: '2026-10-05T00:00:00Z' }),
  ];
  data.messages = [
    message({ id: 'x1', body: 'Top', created_at: '2026-09-10T00:00:00Z' }),
    message({ id: 'x2', body: 'Noch besser', author_id: BOB, created_at: '2026-09-11T00:00:00Z' }),
    message({ id: 'x3', body: 'Ohne Reaktion', created_at: '2026-09-12T00:00:00Z' }),
    message({ id: 'x4', body: 'Vorher', created_at: '2026-08-01T00:00:00Z' }),
  ];
  data.messageReactions = [
    messageReaction({ message_id: 'x1' }), messageReaction({ message_id: 'x2' }), messageReaction({ message_id: 'x2', member_id: BOB, emoji: '🍻' }),
    messageReaction({ message_id: 'x4' }), messageReaction({ message_id: 'x3', active: false }),
  ];
  return data;
}

describe('Protokoll-Erzeugung', () => {
  it('nimmt den Zeitraum vom Ende des vorigen bis zum Ende dieses Termins', () => {
    const data = evening();
    expect(protocolWindow(data.meetings[1]!, data.meetings[0]!, new Date())).toEqual({ start: '2026-09-04T00:00:00Z', end: '2026-10-02T00:00:00Z' });
    expect(protocolWindow(meeting({ archived_at: null }), null, new Date('2026-11-01T00:00:00Z')).start).toBeNull();
  });

  it('listet Beiträge nach Daumen mit Ergebnis, ohne gelöschte und fremde Termine', () => {
    const model = buildProtocol(evening(), 'm1')!;
    expect(model.contributions.map((entry) => [entry.item.id, entry.thumbs, entry.status])).toEqual([['c2', 2, 'übertragen'], ['c1', 0, 'besprochen']]);
  });

  it('ordnet Slots, findet neue Karten und Chat-Highlights des Zeitraums', () => {
    const model = buildProtocol(evening(), 'm1')!;
    expect(model.slots.map((entry) => entry.slot.id)).toEqual(['s1', 's2']);
    expect(model.newIdeas.map((entry) => entry.id)).toEqual(['neu']);
    expect(model.highlights.map((entry) => [entry.message.id, entry.reactions])).toEqual([['x2', 2], ['x1', 1]]);
  });

  it('erzeugt Zeilen und Markdown mit allen Abschnitten', () => {
    const lines = protocolLines(buildProtocol(evening(), 'm1')!, { name, date: (iso) => iso?.slice(0, 10) ?? 'offen', projectTitle: 'Unser Projekt' });
    const markdown = protocolMarkdown(lines);
    expect(markdown).toContain('## Beiträge (2)');
    expect(markdown).toContain('- **Lokale Modelle – übertragen**');
    expect(markdown).toContain('Alice · 2 Daumen · 0 Nachrichten · #ki');
    expect(markdown).toContain('## Neue Karten seit dem letzten Treff (1)');
    expect(markdown).toContain('„Noch besser“');
    expect(buildProtocol(evening(), 'gibt-es-nicht')).toBeNull();
  });
});

describe('PDF-Text', () => {
  it('behält Umlaute und Anführungszeichen, ersetzt Emojis', () => {
    expect(toPdfText('Größe „ü“ – 👍 🍻 ❤️ ✓')).toBe('Größe „ü“ – (+) (Prost) (Herz) ?');
  });

  it('bricht nach Breite um und teilt überlange Wörter', () => {
    const measure = (value: string) => value.length;
    expect(wrapText('eins zwei drei', 9, measure)).toEqual(['eins zwei', 'drei']);
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('a\n\nb', 10, measure)).toEqual(['a', '', 'b']);
  });
});

describe('Export', () => {
  const context = { name, projectTitle: 'Unser Projekt', now: new Date('2026-10-31T23:30:00Z') };

  it('nimmt das Berliner Datum für Dateinamen', () => {
    expect(fileStamp(context.now)).toBe('2026-11-01');
  });

  it('exportiert das Ideennetz als JSON und Markdown ohne Gelöschtes', () => {
    const data = emptySnapshot();
    data.ideas = [idea({ id: 'a', title: 'Radweg', tags: ['stadt'] }), idea({ id: 'b', title: 'Licht', author_id: BOB }), idea({ id: 'z', deleted_at: '2026-10-02T00:00:00Z' })];
    data.links = [{ id: 'l', source_id: 'b', target_id: 'a', label: 'braucht', author_id: BOB, created_at: '2026-10-01T00:00:00Z', deleted_at: null, deleted_by: null }];
    const json = JSON.parse(ideasJson(data, context));
    expect(json.karten.map((card: { id: string }) => card.id)).toEqual(['a', 'b']);
    expect(json.verknuepfungen).toEqual([{ id: 'l', von: 'b', nach: 'a', beschriftung: 'braucht', angelegt_von: 'Bob' }]);
    const markdown = ideasMarkdown(data, context);
    expect(markdown).toContain('## Licht');
    expect(markdown).toContain('- braucht → Radweg');
    expect(markdown).toContain('*von Alice · 0 Daumen · #stadt*');
  });

  it('exportiert den Chat mit Bezug, Reaktionen und ohne gelöschte Nachrichten', () => {
    const data = emptySnapshot();
    data.ideas = [idea({ id: 'a', title: 'Radweg' })];
    data.messages = [message({ id: '1', body: 'Zur Karte', idea_id: 'a' }), message({ id: '2', body: 'weg', deleted_at: '2026-10-02T00:00:00Z' })];
    data.messageReactions = [messageReaction({ message_id: '1', member_id: BOB, emoji: '🍻' })];
    const json = JSON.parse(chatJson(data, context));
    expect(json.nachrichten).toHaveLength(1);
    expect(json.nachrichten[0]).toMatchObject({ von: 'Alice', bezug: 'Karte: Radweg', reaktionen: [{ emoji: '🍻', von: 'Bob' }] });
    expect(chatMarkdown(data, context, (iso) => iso)).toContain('**Alice** · 2026-10-01T10:00:00Z · Karte: Radweg  \nZur Karte  \n🍻');
  });

  it('zeichnet das Netz als SVG mit Karten, Pfeilen und maskiertem Text', () => {
    const ideas = [idea({ id: 'a', title: 'A & <B>' }), idea({ id: 'b', title: 'Zweite Karte' })];
    const { svg, width } = buildNetworkSvg({
      ideas, links: [{ id: 'l', source_id: 'a', target_id: 'b', label: 'führt zu', author_id: ALICE, created_at: '', deleted_at: null, deleted_by: null }],
      position: (entry) => (entry.id === 'a' ? { x: 0, y: 0 } : { x: 300, y: 200 }), author: name, color: () => '#b5651d', accent: '#98623b', title: 'Netz',
    });
    expect(svg).toContain('A &amp; &lt;B&gt;');
    expect(svg).toContain('marker-end="url(#pfeil)"');
    expect(svg).toContain('führt zu');
    expect(width).toBeGreaterThan(500);
    expect(escapeXml(`"'`)).toBe('&quot;&apos;');
    expect(titleLines('ein sehr langer Titel der über mehrere Zeilen geht und noch weiter läuft bis zum Ende')).toHaveLength(3);
  });
});

describe('Protokoll als PDF', () => {
  it('erzeugt ein mehrseitiges PDF mit Umlauten und ersetzten Emojis', async () => {
    const { protocolPdf } = await import('../src/lib/protocol-pdf');
    const { PDFDocument } = await import('pdf-lib');
    const lines = protocolLines(buildProtocol(evening(), 'm1')!, { name, date: () => '1. Oktober 2026', projectTitle: 'Größere Pläne 🍻' });
    const many = [...lines, ...Array.from({ length: 80 }, (_, index) => ({ style: 'item' as const, text: `Punkt ${index} – „Übertrag“`, detail: 'Daumen 👍' }))];
    const bytes = await protocolPdf(many, 'Erstellt heute');
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
    expect(parsed.getTitle()).toBe('Protokoll KI Stammtisch Münster');
  });
});
