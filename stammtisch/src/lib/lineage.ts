import type { Idea } from './types';

export interface LineageNode {
  idea: Idea;
  children: LineageNode[];
}

export function ancestors(ideas: readonly Idea[], ideaId: string): Idea[] {
  const byId = new Map(ideas.map((idea) => [idea.id, idea]));
  const chain: Idea[] = [];
  const seen = new Set([ideaId]);
  let parentId = byId.get(ideaId)?.parent_id ?? null;
  while (parentId && !seen.has(parentId)) {
    const parent = byId.get(parentId);
    if (!parent) break;
    chain.push(parent);
    seen.add(parentId);
    parentId = parent.parent_id;
  }
  return chain;
}

export function descendants(ideas: readonly Idea[], ideaId: string): LineageNode[] {
  const children = new Map<string, Idea[]>();
  for (const idea of ideas) {
    if (!idea.parent_id || idea.deleted_at !== null) continue;
    const list = children.get(idea.parent_id) ?? [];
    list.push(idea);
    children.set(idea.parent_id, list);
  }
  const seen = new Set<string>([ideaId]);
  const build = (id: string): LineageNode[] =>
    (children.get(id) ?? [])
      .filter((child) => !seen.has(child.id) && seen.add(child.id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((child) => ({ idea: child, children: build(child.id) }));
  return build(ideaId);
}

export function countNodes(nodes: readonly LineageNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countNodes(node.children), 0);
}
