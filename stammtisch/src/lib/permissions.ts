import type { Contribution, Meeting, Role } from './types';

export interface Actor {
  memberId: string;
  role: Role;
}

interface Authored {
  author_id: string;
  deleted_at: string | null;
}

export function isModerator(actor: Actor | null): boolean {
  return actor?.role === 'moderator';
}

export function canEdit(item: Authored, actor: Actor | null): boolean {
  return actor !== null && item.deleted_at === null && item.author_id === actor.memberId;
}

export function canDelete(item: Authored, actor: Actor | null): boolean {
  if (actor === null || item.deleted_at !== null) return false;
  return item.author_id === actor.memberId || isModerator(actor);
}

export function canRestore(item: { deleted_at: string | null }, actor: Actor | null): boolean {
  return item.deleted_at !== null && isModerator(actor);
}

export function canEditContribution(item: Contribution, meeting: Meeting | undefined, actor: Actor | null): boolean {
  return meeting?.status === 'open' && item.status !== 'uebertragen' && canEdit(item, actor);
}

export function canChangeContributionStatus(
  item: Contribution,
  meeting: Meeting | undefined,
  actor: Actor | null,
): boolean {
  if (actor === null || meeting?.status !== 'open' || item.deleted_at !== null || item.status === 'uebertragen') {
    return false;
  }
  return item.author_id === actor.memberId || isModerator(actor);
}

export function canChangeMeeting(meeting: Meeting | undefined, actor: Actor | null): boolean {
  return actor !== null && meeting?.status === 'open';
}

export function canOfferSlot(meeting: Meeting | undefined, actor: Actor | null): boolean {
  return actor !== null && meeting?.status === 'open';
}

export function canReorderSlots(meeting: Meeting | undefined, actor: Actor | null): boolean {
  return isModerator(actor) && meeting?.status === 'open';
}

export function canPinQuestion(actor: Actor | null): boolean {
  return isModerator(actor);
}

export function canBranch(item: { deleted_at: string | null }, actor: Actor | null): boolean {
  return actor !== null && item.deleted_at === null;
}
