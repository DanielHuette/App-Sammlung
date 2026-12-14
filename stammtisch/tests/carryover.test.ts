import { describe, expect, it } from 'vitest';
import { archivedMeetings, carryOverCandidates, contributionChain, isMeetingDue } from '../src/lib/carryover';
import { contribution, meeting } from './fixtures';

describe('Übertrag und Termin', () => {
  it('ein Termin ist sechs Stunden nach Beginn vorbei', () => {
    const m = meeting({ starts_at: '2026-11-05T18:00:00Z' });
    expect(isMeetingDue(m, new Date('2026-11-05T23:59:00Z'))).toBe(false);
    expect(isMeetingDue(m, new Date('2026-11-06T00:01:00Z'))).toBe(true);
    expect(isMeetingDue(meeting({ starts_at: null }), new Date('2030-01-01T00:00:00Z'))).toBe(false);
    expect(isMeetingDue(meeting({ status: 'archived' }), new Date('2030-01-01T00:00:00Z'))).toBe(false);
  });

  it('überträgt nur offene, nicht gelöschte Beiträge des Termins', () => {
    const items = [
      contribution({ id: 'offen' }),
      contribution({ id: 'erledigt', status: 'erledigt' }),
      contribution({ id: 'geloescht', deleted_at: '2026-10-02T10:00:00Z' }),
      contribution({ id: 'anderer', meeting_id: 'meeting-2' }),
    ];
    expect(carryOverCandidates(items, 'meeting-1').map((item) => item.id)).toEqual(['offen']);
  });

  it('folgt der Kette übertragener Beiträge und bricht Zyklen ab', () => {
    const items = [
      contribution({ id: 'c3', carried_from_id: 'c2', meeting_id: 'm3' }),
      contribution({ id: 'c2', carried_from_id: 'c1', meeting_id: 'm2' }),
      contribution({ id: 'c1', meeting_id: 'm1' }),
      contribution({ id: 'x1', carried_from_id: 'x2' }),
      contribution({ id: 'x2', carried_from_id: 'x1' }),
    ];
    expect(contributionChain(items, 'c3').map((item) => item.id)).toEqual(['c3', 'c2', 'c1']);
    expect(contributionChain(items, 'x1').map((item) => item.id)).toEqual(['x1', 'x2']);
  });

  it('listet archivierte Termine, neuester zuerst', () => {
    const list = archivedMeetings([
      meeting({ id: 'alt', status: 'archived', archived_at: '2026-09-01T00:00:00Z' }),
      meeting({ id: 'offen' }),
      meeting({ id: 'neu', status: 'archived', archived_at: '2026-10-01T00:00:00Z' }),
    ]);
    expect(list.map((item) => item.id)).toEqual(['neu', 'alt']);
  });
});
