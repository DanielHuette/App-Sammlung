import { describe, expect, it } from 'vitest';
import {
  commentsFor, hasThumb, positionOf, sortIdeas, spiralPosition, thumbsCount, visibleLinks,
} from '../src/lib/selectors';
import { chooseStageMode } from '../src/lib/stage/mode';
import type { Comment, IdeaLink, Reaction } from '../src/lib/types';
import { ALICE, BOB, idea } from './fixtures';

const reaction = (overrides: Partial<Reaction>): Reaction => ({
  id: 'r', member_id: ALICE, idea_id: 'idea-1', contribution_id: null, slot_id: null, active: true, updated_at: '2026-10-01T00:00:00Z', ...overrides,
});

describe('Ableitungen', () => {
  it('zählt nur aktive Daumen des Ziels', () => {
    const reactions = [reaction({ id: '1' }), reaction({ id: '2', member_id: BOB, active: false }), reaction({ id: '3', idea_id: 'x' })];
    expect(thumbsCount(reactions, { ideaId: 'idea-1' })).toBe(1);
    expect(hasThumb(reactions, BOB, { ideaId: 'idea-1' })).toBe(false);
  });

  it('sammelt Kommentare über eine Kette, ohne gelöschte', () => {
    const base = { idea_id: null, author_id: ALICE, deleted_by: null } as const;
    const comments: Comment[] = [
      { ...base, id: 'b', contribution_id: 'c2', body: 'neu', created_at: '2026-10-02T00:00:00Z', deleted_at: null },
      { ...base, id: 'a', contribution_id: 'c1', body: 'alt', created_at: '2026-10-01T00:00:00Z', deleted_at: null },
      { ...base, id: 'x', contribution_id: 'c1', body: 'weg', created_at: '2026-10-01T00:00:00Z', deleted_at: '2026-10-03T00:00:00Z' },
    ];
    expect(commentsFor(comments, [{ contributionId: 'c2' }, { contributionId: 'c1' }]).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('blendet Verknüpfungen zu gelöschten Karten aus', () => {
    const ideas = [idea({ id: 'a' }), idea({ id: 'b', deleted_at: '2026-10-02T00:00:00Z' }), idea({ id: 'c' })];
    const link = (id: string, source: string, target: string): IdeaLink => ({
      id, source_id: source, target_id: target, label: null, author_id: ALICE, created_at: '', deleted_at: null, deleted_by: null,
    });
    expect(visibleLinks([link('1', 'a', 'b'), link('2', 'a', 'c')], ideas).map((l) => l.id)).toEqual(['2']);
  });

  it('verteilt Karten ohne Position stabil auf einer Spirale', () => {
    expect(spiralPosition(0)).toEqual({ x: 0, y: 0 });
    const ideas = [idea({ id: 'a', created_at: '2026-10-01T00:00:00Z' }), idea({ id: 'b', created_at: '2026-10-02T00:00:00Z' })];
    expect(positionOf([], ideas, ideas[1]!)).toEqual(spiralPosition(1));
    expect(positionOf([{ idea_id: 'b', x: 5, y: 6, updated_by: ALICE, updated_at: '' }], ideas, ideas[1]!)).toEqual({ x: 5, y: 6 });
  });

  it('sortiert nach Beliebtheit, bei Gleichstand die neuere zuerst', () => {
    const ideas = [idea({ id: 'a', created_at: '2026-10-01T00:00:00Z' }), idea({ id: 'b', created_at: '2026-10-02T00:00:00Z' })];
    expect(sortIdeas(ideas, 'beliebt', [reaction({ idea_id: 'a' })], []).map((i) => i.id)).toEqual(['a', 'b']);
    expect(sortIdeas(ideas, 'neu', [], []).map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('Darstellung der Bühne', () => {
  const strong = { reducedMotion: false, saveData: false, webgl: true, cores: 8, memoryGb: 8 };
  it('wählt 3D auf starken Geräten, sonst Video oder Standbild', () => {
    expect(chooseStageMode(strong)).toBe('webgl');
    expect(chooseStageMode({ ...strong, webgl: false })).toBe('video');
    expect(chooseStageMode({ ...strong, cores: 2 })).toBe('video');
    expect(chooseStageMode({ ...strong, memoryGb: 2 })).toBe('video');
    expect(chooseStageMode({ ...strong, reducedMotion: true })).toBe('still');
    expect(chooseStageMode({ ...strong, saveData: true })).toBe('still');
  });
});
