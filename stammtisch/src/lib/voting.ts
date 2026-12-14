import type { AppSettings, LogoCandidate } from './types';

export const PICKS_PER_MEMBER = 3;

export interface TallyEntry {
  candidate_id: string;
  votes: number;
}

export type WinnerOutcome =
  | { status: 'empty' }
  | { status: 'winner'; candidateId: string; votes: number }
  | { status: 'tie'; candidateIds: string[]; votes: number };

export function activeCandidates(candidates: LogoCandidate[]): LogoCandidate[] {
  return candidates.filter((candidate) => candidate.deleted_at === null);
}

export function isVotingOpen(settings: AppSettings | null, candidates: LogoCandidate[]): boolean {
  return settings?.logo_results_released_at == null && activeCandidates(candidates).length >= PICKS_PER_MEMBER;
}

export function needsToVote(settings: AppSettings | null, candidates: LogoCandidate[], myVotes: string[]): boolean {
  return isVotingOpen(settings, candidates) && myVotes.length === 0;
}

export function togglePick(selected: readonly string[], candidateId: string): string[] {
  if (selected.includes(candidateId)) return selected.filter((id) => id !== candidateId);
  if (selected.length >= PICKS_PER_MEMBER) return [...selected];
  return [...selected, candidateId];
}

export function isCompletePick(selected: readonly string[]): boolean {
  return new Set(selected).size === PICKS_PER_MEMBER;
}

export function tally(candidateIds: readonly string[], votes: readonly { candidate_id: string }[]): TallyEntry[] {
  const counts = new Map(candidateIds.map((id) => [id, 0]));
  for (const vote of votes) {
    const current = counts.get(vote.candidate_id);
    if (current !== undefined) counts.set(vote.candidate_id, current + 1);
  }
  return [...counts.entries()]
    .map(([candidate_id, count]) => ({ candidate_id, votes: count }))
    .sort((a, b) => b.votes - a.votes || a.candidate_id.localeCompare(b.candidate_id));
}

export function determineWinner(entries: readonly TallyEntry[]): WinnerOutcome {
  const top = entries.reduce((max, entry) => Math.max(max, entry.votes), 0);
  if (top === 0) return { status: 'empty' };
  const leaders = entries.filter((entry) => entry.votes === top).map((entry) => entry.candidate_id);
  if (leaders.length === 1) return { status: 'winner', candidateId: leaders[0]!, votes: top };
  return { status: 'tie', candidateIds: [...leaders].sort(), votes: top };
}
