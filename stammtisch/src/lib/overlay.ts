import type { QueuedOp } from './queue';
import type { Contribution, ContributionKind, Idea, IdeaLink, Message, MessageReaction, Reaction, ReactionEmoji, Snapshot, TalkSlot } from './types';

export interface View {
  data: Snapshot;
  pendingIds: Set<string>;
}

type Args = Record<string, unknown>;

const str = (args: Args, key: string): string => String(args[key] ?? '');
const optStr = (args: Args, key: string): string | null => (args[key] == null ? null : String(args[key]));
const num = (args: Args, key: string): number => Number(args[key]);
const strList = (args: Args, key: string): string[] | null =>
  Array.isArray(args[key]) ? (args[key] as unknown[]).map(String) : null;

function upsert<T>(rows: T[], row: T, key: (item: T) => string): T[] {
  const id = key(row);
  const index = rows.findIndex((item) => key(item) === id);
  if (index === -1) return [...rows, row];
  const copy = [...rows];
  copy[index] = row;
  return copy;
}

function patch<T extends { id: string }>(rows: T[], id: string, change: Partial<T>): T[] {
  return rows.map((row) => (row.id === id ? { ...row, ...change } : row));
}

function applyOne(data: Snapshot, op: QueuedOp, me: string): Snapshot {
  const a = op.args;
  const at = op.createdAt;
  switch (op.rpc) {
    case 'create_idea': {
      const id = str(a, 'p_id');
      if (data.ideas.some((idea) => idea.id === id)) return data;
      const parentId = optStr(a, 'p_parent_id');
      const idea: Idea = {
        id, title: str(a, 'p_title'), body: str(a, 'p_body'), kind: 'text', attachment_id: null, preview_text: null, author_id: me, parent_id: parentId, tags: strList(a, 'p_tags') ?? [],
        source_message_id: optStr(a, 'p_source_message_id'), created_at: at, updated_at: at, version: 1, deleted_at: null, deleted_by: null,
      };
      const positions =
        a['p_x'] != null && a['p_y'] != null
          ? upsert(data.positions, { idea_id: id, x: num(a, 'p_x'), y: num(a, 'p_y'), updated_by: me, updated_at: at }, (p) => p.idea_id)
          : data.positions;
      const links = parentId
        ? [...data.links, { id: `pending-${op.id}`, source_id: id, target_id: parentId, label: 'baut auf', author_id: me, created_at: at, deleted_at: null, deleted_by: null }]
        : data.links;
      return { ...data, ideas: [...data.ideas, idea], positions, links };
    }
    case 'update_idea': {
      const tags = strList(a, 'p_tags');
      return {
        ...data,
        ideas: patch(data.ideas, str(a, 'p_id'), { title: str(a, 'p_title'), body: str(a, 'p_body'), updated_at: at, ...(tags ? { tags } : {}) }),
      };
    }
    case 'move_idea':
      return {
        ...data,
        positions: upsert(data.positions, { idea_id: str(a, 'p_id'), x: num(a, 'p_x'), y: num(a, 'p_y'), updated_by: me, updated_at: at }, (p) => p.idea_id),
      };
    case 'create_link': {
      const exists = data.links.some(
        (link) => link.deleted_at === null && link.source_id === str(a, 'p_source_id') && link.target_id === str(a, 'p_target_id'),
      );
      if (exists) return data;
      const link: IdeaLink = {
        id: str(a, 'p_id'), source_id: str(a, 'p_source_id'), target_id: str(a, 'p_target_id'),
        label: optStr(a, 'p_label'), author_id: me, created_at: at, deleted_at: null, deleted_by: null,
      };
      return { ...data, links: [...data.links, link] };
    }
    case 'rename_link':
      return { ...data, links: patch(data.links, str(a, 'p_id'), { label: optStr(a, 'p_label') }) };
    case 'set_reaction': {
      const ideaId = optStr(a, 'p_idea_id');
      const contributionId = optStr(a, 'p_contribution_id');
      const slotId = optStr(a, 'p_slot_id');
      const existing = data.reactions.find(
        (r) => r.member_id === me && r.idea_id === ideaId && r.contribution_id === contributionId && (r.slot_id ?? null) === slotId,
      );
      const reaction: Reaction = {
        id: existing?.id ?? `pending-${op.id}`, member_id: me, idea_id: ideaId, contribution_id: contributionId, slot_id: slotId,
        active: Boolean(a['p_active']), updated_at: at,
      };
      return { ...data, reactions: upsert(data.reactions, reaction, (r) => r.id) };
    }
    case 'change_meeting':
      return {
        ...data,
        meetings: patch(data.meetings, str(a, 'p_meeting_id'), { starts_at: optStr(a, 'p_starts_at'), location: str(a, 'p_location') }),
      };
    case 'add_contribution': {
      const id = str(a, 'p_id');
      if (data.contributions.some((item) => item.id === id)) return data;
      const contribution: Contribution = {
        id, meeting_id: str(a, 'p_meeting_id'), kind: str(a, 'p_kind') as ContributionKind, title: str(a, 'p_title'),
        body: str(a, 'p_body'), idea_id: optStr(a, 'p_idea_id'), author_id: me, tags: strList(a, 'p_tags') ?? [], status: 'offen', carried_from_id: null,
        created_at: at, updated_at: at, version: 1, deleted_at: null, deleted_by: null,
      };
      return { ...data, contributions: [...data.contributions, contribution] };
    }
    case 'update_contribution':
      return {
        ...data,
        contributions: patch(data.contributions, str(a, 'p_id'), {
          kind: str(a, 'p_kind') as ContributionKind, title: str(a, 'p_title'), body: str(a, 'p_body'), idea_id: optStr(a, 'p_idea_id'),
          ...(strList(a, 'p_tags') ? { tags: strList(a, 'p_tags')! } : {}),
        }),
      };
    case 'set_contribution_status':
      return { ...data, contributions: patch(data.contributions, str(a, 'p_id'), { status: str(a, 'p_status') as Contribution['status'] }) };
    case 'delete_item':
    case 'restore_item':
      return applySoftDelete(data, str(a, 'p_kind'), str(a, 'p_id'), op.rpc === 'delete_item' ? at : null, me);
    case 'send_message': {
      const id = str(a, 'p_id');
      if (data.messages.some((item) => item.id === id)) return data;
      const message: Message = {
        id, idea_id: optStr(a, 'p_idea_id'), contribution_id: optStr(a, 'p_contribution_id'), author_id: me, body: str(a, 'p_body'),
        reply_to_id: optStr(a, 'p_reply_to_id'), mentions: strList(a, 'p_mentions') ?? [], attachment_id: optStr(a, 'p_attachment_id'),
        created_at: at, edited_at: null, version: 1, deleted_at: null, deleted_by: null,
      };
      return { ...data, messages: [...data.messages, message] };
    }
    case 'edit_message':
      return {
        ...data,
        messages: patch(data.messages, str(a, 'p_id'), { body: str(a, 'p_body'), mentions: strList(a, 'p_mentions') ?? [], edited_at: at }),
      };
    case 'set_message_reaction': {
      const reaction: MessageReaction = {
        message_id: str(a, 'p_message_id'), member_id: me, emoji: str(a, 'p_emoji') as ReactionEmoji, active: Boolean(a['p_active']), updated_at: at,
      };
      return { ...data, messageReactions: upsert(data.messageReactions, reaction, (r) => `${r.message_id}|${r.member_id}|${r.emoji}`) };
    }
    case 'add_slot': {
      const id = str(a, 'p_id');
      if (data.slots.some((item) => item.id === id)) return data;
      const slot: TalkSlot = {
        id, meeting_id: str(a, 'p_meeting_id'), title: str(a, 'p_title'), duration_minutes: num(a, 'p_duration_minutes'), author_id: me,
        position: null, created_at: at, deleted_at: null, deleted_by: null,
      };
      return { ...data, slots: [...data.slots, slot] };
    }
  }
}

function applySoftDelete(data: Snapshot, kind: string, id: string, deletedAt: string | null, me: string): Snapshot {
  const change = { deleted_at: deletedAt, deleted_by: deletedAt ? me : null };
  switch (kind) {
    case 'idea':
      return { ...data, ideas: patch(data.ideas, id, change) };
    case 'link':
      return { ...data, links: patch(data.links, id, change) };
    case 'comment':
      return { ...data, comments: patch(data.comments, id, change) };
    case 'contribution':
      return { ...data, contributions: patch(data.contributions, id, change) };
    case 'logo':
      return { ...data, candidates: patch(data.candidates, id, change) };
    case 'message':
      return { ...data, messages: patch(data.messages, id, change) };
    case 'slot':
      return { ...data, slots: patch(data.slots, id, change) };
    default:
      return data;
  }
}

function pendingKey(op: QueuedOp): string | null {
  const id = op.args['p_id'] ?? op.args['p_meeting_id'] ?? op.args['p_message_id'] ?? op.args['p_idea_id'] ?? op.args['p_contribution_id'] ?? op.args['p_slot_id'];
  return typeof id === 'string' ? id : null;
}

export function applyPending(data: Snapshot, pending: readonly QueuedOp[], me: string | null): View {
  const pendingIds = new Set<string>();
  if (me === null) return { data, pendingIds };
  let view = data;
  for (const op of pending) {
    view = applyOne(view, op, me);
    const key = pendingKey(op);
    if (key) pendingIds.add(key);
  }
  return { data: view, pendingIds };
}
