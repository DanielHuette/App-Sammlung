import type { Comment, Idea, IdeaLink, IdeaPosition, Reaction } from './types';

export interface Target {
  ideaId?: string;
  contributionId?: string;
  slotId?: string;
}

interface Targeted {
  idea_id: string | null;
  contribution_id: string | null;
  slot_id?: string | null;
}

function matches(item: Targeted, target: Target): boolean {
  if (target.ideaId) return item.idea_id === target.ideaId;
  if (target.slotId) return item.slot_id === target.slotId;
  return item.contribution_id === target.contributionId;
}

export function thumbsCount(reactions: readonly Reaction[], target: Target): number {
  return reactions.filter((reaction) => reaction.active && matches(reaction, target)).length;
}

export function hasThumb(reactions: readonly Reaction[], memberId: string | null, target: Target): boolean {
  return reactions.some((reaction) => reaction.active && reaction.member_id === memberId && matches(reaction, target));
}

export function commentsFor(comments: readonly Comment[], targets: readonly Target[]): Comment[] {
  return comments
    .filter((comment) => comment.deleted_at === null && targets.some((target) => matches(comment, target)))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function visibleIdeas(ideas: readonly Idea[]): Idea[] {
  return ideas.filter((idea) => idea.deleted_at === null);
}

export function visibleLinks(links: readonly IdeaLink[], ideas: readonly Idea[]): IdeaLink[] {
  const visible = new Set(visibleIdeas(ideas).map((idea) => idea.id));
  return links.filter((link) => link.deleted_at === null && visible.has(link.source_id) && visible.has(link.target_id));
}

export function linkCount(links: readonly IdeaLink[], ideaId: string): number {
  return links.filter((link) => link.source_id === ideaId || link.target_id === ideaId).length;
}

export function spiralPosition(index: number): { x: number; y: number } {
  const angle = index * 2.399963;
  const radius = 190 * Math.sqrt(index);
  return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius * 0.8) };
}

export function positionOf(positions: readonly IdeaPosition[], ideas: readonly Idea[], idea: Idea): { x: number; y: number } {
  const stored = positions.find((position) => position.idea_id === idea.id);
  if (stored) return { x: stored.x, y: stored.y };
  const order = [...ideas].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return spiralPosition(order.findIndex((item) => item.id === idea.id));
}

export type IdeaSort = 'neu' | 'beliebt' | 'vernetzt';

export function sortIdeas(ideas: readonly Idea[], sort: IdeaSort, reactions: readonly Reaction[], links: readonly IdeaLink[]): Idea[] {
  const score = (idea: Idea) =>
    sort === 'beliebt' ? thumbsCount(reactions, { ideaId: idea.id }) : sort === 'vernetzt' ? linkCount(links, idea.id) : 0;
  return [...ideas].sort((a, b) => score(b) - score(a) || b.created_at.localeCompare(a.created_at));
}

export function matchesSearch(idea: Idea, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase('de-DE');
  return needle === '' || `${idea.title} ${idea.body}`.toLocaleLowerCase('de-DE').includes(needle);
}
