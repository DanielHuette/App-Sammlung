import { describe, expect, it } from 'vitest';
import {
  canChangeContributionStatus, canChangeMeeting, canDelete, canEdit, canEditContribution, canRestore,
} from '../src/lib/permissions';
import { ALICE, BOB, MOD, contribution, idea, meeting } from './fixtures';

const alice = { memberId: ALICE, role: 'member' as const };
const bob = { memberId: BOB, role: 'member' as const };
const mod = { memberId: MOD, role: 'moderator' as const };

describe('Rechte', () => {
  it('fremde Karten sind nicht bearbeitbar, auch nicht für den Moderator', () => {
    expect(canEdit(idea(), alice)).toBe(true);
    expect(canEdit(idea(), bob)).toBe(false);
    expect(canEdit(idea(), mod)).toBe(false);
    expect(canEdit(idea(), null)).toBe(false);
  });

  it('löschen dürfen nur Ersteller oder Moderator', () => {
    expect(canDelete(idea(), alice)).toBe(true);
    expect(canDelete(idea(), mod)).toBe(true);
    expect(canDelete(idea(), bob)).toBe(false);
    expect(canDelete(idea({ deleted_at: '2026-10-02T00:00:00Z' }), alice)).toBe(false);
  });

  it('wiederherstellen darf nur der Moderator', () => {
    const deleted = idea({ deleted_at: '2026-10-02T00:00:00Z' });
    expect(canRestore(deleted, mod)).toBe(true);
    expect(canRestore(deleted, alice)).toBe(false);
    expect(canRestore(idea(), mod)).toBe(false);
  });

  it('Beiträge archivierter Termine und übertragene Beiträge bleiben unverändert', () => {
    expect(canEditContribution(contribution(), meeting(), alice)).toBe(true);
    expect(canEditContribution(contribution(), meeting({ status: 'archived' }), alice)).toBe(false);
    expect(canEditContribution(contribution({ status: 'uebertragen' }), meeting(), alice)).toBe(false);
    expect(canChangeContributionStatus(contribution(), meeting(), mod)).toBe(true);
    expect(canChangeContributionStatus(contribution(), meeting(), bob)).toBe(false);
  });

  it('den offenen Termin darf jeder ändern', () => {
    expect(canChangeMeeting(meeting(), bob)).toBe(true);
    expect(canChangeMeeting(meeting({ status: 'archived' }), mod)).toBe(false);
    expect(canChangeMeeting(meeting(), null)).toBe(false);
  });
});
