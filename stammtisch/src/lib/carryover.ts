import type { Contribution, Meeting } from './types';

export const MEETING_DUE_AFTER_MS = 6 * 60 * 60 * 1000;

export function isMeetingDue(meeting: Meeting, now: Date): boolean {
  if (meeting.status !== 'open' || meeting.starts_at === null) return false;
  return new Date(meeting.starts_at).getTime() + MEETING_DUE_AFTER_MS < now.getTime();
}

export function carryOverCandidates(contributions: readonly Contribution[], meetingId: string): Contribution[] {
  return contributions.filter(
    (item) => item.meeting_id === meetingId && item.status === 'offen' && item.deleted_at === null,
  );
}

export function contributionChain(contributions: readonly Contribution[], contributionId: string): Contribution[] {
  const byId = new Map(contributions.map((item) => [item.id, item]));
  const chain: Contribution[] = [];
  const seen = new Set<string>();
  let current = byId.get(contributionId);
  while (current && !seen.has(current.id)) {
    chain.push(current);
    seen.add(current.id);
    current = current.carried_from_id ? byId.get(current.carried_from_id) : undefined;
  }
  return chain;
}

export function openMeeting(meetings: readonly Meeting[]): Meeting | undefined {
  return meetings.find((meeting) => meeting.status === 'open');
}

export function archivedMeetings(meetings: readonly Meeting[]): Meeting[] {
  return meetings
    .filter((meeting) => meeting.status === 'archived')
    .sort((a, b) => (b.archived_at ?? b.created_at).localeCompare(a.archived_at ?? a.created_at));
}
