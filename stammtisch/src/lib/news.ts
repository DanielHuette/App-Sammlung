import type { Message } from './types';

interface Stamped {
  author_id: string;
  created_at: string;
  updated_at?: string;
  edited_at?: string | null;
  deleted_at: string | null;
}

export type Novelty = 'neu' | 'geaendert' | null;

export function novelty(item: Stamped, since: string | null, me: string | null): Novelty {
  if (since === null || item.deleted_at !== null || item.author_id === me) return null;
  if (item.created_at > since) return 'neu';
  const changed = item.edited_at ?? item.updated_at ?? null;
  return changed !== null && changed > since ? 'geaendert' : null;
}

export function countNovel(items: readonly Stamped[], since: string | null, me: string | null): number {
  return items.filter((item) => novelty(item, since, me) !== null).length;
}

export function unreadCount(messages: readonly Message[], readAt: string | null, me: string | null): number {
  return messages.filter((message) => message.deleted_at === null && message.author_id !== me && (readAt === null || message.created_at > readAt)).length;
}

export function visitBaseline(local: string | null, server: string | null): string | null {
  if (local === null) return server;
  if (server === null) return local;
  return local > server ? local : server;
}
