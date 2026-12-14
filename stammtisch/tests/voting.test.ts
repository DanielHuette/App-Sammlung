import { describe, expect, it } from 'vitest';
import { determineWinner, isCompletePick, needsToVote, tally, togglePick } from '../src/lib/voting';
import { candidate, settings } from './fixtures';

const three = [candidate('a'), candidate('b'), candidate('c')];

describe('Logo-Abstimmung', () => {
  it('nimmt höchstens drei Kandidaten an und schaltet um', () => {
    let picks = togglePick([], 'a');
    picks = togglePick(picks, 'b');
    picks = togglePick(picks, 'c');
    expect(togglePick(picks, 'd')).toEqual(['a', 'b', 'c']);
    expect(togglePick(picks, 'b')).toEqual(['a', 'c']);
    expect(isCompletePick(picks)).toBe(true);
    expect(isCompletePick(['a', 'a', 'b'])).toBe(false);
  });

  it('verlangt die Abstimmung nur bei mindestens drei Kandidaten und vor der Freigabe', () => {
    expect(needsToVote(settings(), three, [])).toBe(true);
    expect(needsToVote(settings(), three.slice(0, 2), [])).toBe(false);
    expect(needsToVote(settings(), three, ['a'])).toBe(false);
    expect(needsToVote(settings({ logo_results_released_at: '2026-10-02T10:00:00Z' }), three, [])).toBe(false);
  });

  it('zählt gelöschte Kandidaten nicht mit', () => {
    const withDeleted = [...three.slice(0, 2), candidate('c', { deleted_at: '2026-10-02T10:00:00Z' })];
    expect(needsToVote(settings(), withDeleted, [])).toBe(false);
  });

  it('häufigste Nennung gewinnt', () => {
    const votes = [{ candidate_id: 'a' }, { candidate_id: 'a' }, { candidate_id: 'b' }, { candidate_id: 'x' }];
    const entries = tally(['a', 'b', 'c'], votes);
    expect(entries).toEqual([
      { candidate_id: 'a', votes: 2 },
      { candidate_id: 'b', votes: 1 },
      { candidate_id: 'c', votes: 0 },
    ]);
    expect(determineWinner(entries)).toEqual({ status: 'winner', candidateId: 'a', votes: 2 });
  });

  it('meldet Gleichstand zur Entscheidung durch den Moderator', () => {
    const entries = tally(['a', 'b', 'c'], [{ candidate_id: 'b' }, { candidate_id: 'a' }]);
    expect(determineWinner(entries)).toEqual({ status: 'tie', candidateIds: ['a', 'b'], votes: 1 });
  });

  it('ohne Stimmen gibt es keinen Gewinner', () => {
    expect(determineWinner(tally(['a'], []))).toEqual({ status: 'empty' });
  });
});
