import { t } from './i18n.svelte';
import { orderSlots } from './slots';
import { thumbsCount } from './selectors';
import type { Contribution, Idea, Meeting, MeetingChange, Message, Snapshot, TalkSlot } from './types';

export type ProtocolStatus = 'besprochen' | 'offen' | 'übertragen';

export interface ProtocolModel {
  meeting: Meeting;
  previous: Meeting | null;
  windowStart: string | null;
  windowEnd: string;
  contributions: { item: Contribution; thumbs: number; status: ProtocolStatus; comments: number }[];
  slots: { slot: TalkSlot; thumbs: number }[];
  newIdeas: Idea[];
  highlights: { message: Message; reactions: number }[];
  changes: MeetingChange[];
}

const STATUS: Record<Contribution['status'], ProtocolStatus> = { erledigt: 'besprochen', offen: 'offen', uebertragen: 'übertragen' };
export const HIGHLIGHT_LIMIT = 5;

export function protocolWindow(meeting: Meeting, previous: Meeting | null, now: Date): { start: string | null; end: string } {
  return {
    start: previous ? (previous.archived_at ?? previous.starts_at ?? previous.created_at) : null,
    end: meeting.archived_at ?? now.toISOString(),
  };
}

function inWindow(at: string, start: string | null, end: string): boolean {
  return (start === null || at > start) && at <= end;
}

export function buildProtocol(data: Snapshot, meetingId: string, now: Date = new Date()): ProtocolModel | null {
  const meeting = data.meetings.find((entry) => entry.id === meetingId);
  if (!meeting) return null;
  const previous = data.meetings.find((entry) => entry.id === meeting.previous_meeting_id) ?? null;
  const { start, end } = protocolWindow(meeting, previous, now);
  const messageCount = (contributionId: string) =>
    data.messages.filter((message) => message.contribution_id === contributionId && message.deleted_at === null).length
    + data.comments.filter((comment) => comment.contribution_id === contributionId && comment.deleted_at === null).length;

  const contributions = data.contributions
    .filter((item) => item.meeting_id === meeting.id && item.deleted_at === null)
    .map((item) => ({ item, thumbs: thumbsCount(data.reactions, { contributionId: item.id }), status: STATUS[item.status], comments: messageCount(item.id) }))
    .sort((a, b) => b.thumbs - a.thumbs || a.item.created_at.localeCompare(b.item.created_at));

  const slots = orderSlots(data.slots.filter((slot) => slot.meeting_id === meeting.id), data.reactions)
    .map((slot) => ({ slot, thumbs: thumbsCount(data.reactions, { slotId: slot.id }) }));

  const newIdeas = data.ideas
    .filter((idea) => idea.deleted_at === null && inWindow(idea.created_at, start, end))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const reactionCount = new Map<string, number>();
  for (const reaction of data.messageReactions) {
    if (reaction.active) reactionCount.set(reaction.message_id, (reactionCount.get(reaction.message_id) ?? 0) + 1);
  }
  const highlights = data.messages
    .filter((message) => message.deleted_at === null && inWindow(message.created_at, start, end) && (reactionCount.get(message.id) ?? 0) > 0)
    .map((message) => ({ message, reactions: reactionCount.get(message.id) ?? 0 }))
    .sort((a, b) => b.reactions - a.reactions || a.message.created_at.localeCompare(b.message.created_at))
    .slice(0, HIGHLIGHT_LIMIT);

  const changes = data.meetingChanges.filter((change) => change.meeting_id === meeting.id).sort((a, b) => a.version - b.version);
  return { meeting, previous, windowStart: start, windowEnd: end, contributions, slots, newIdeas, highlights, changes };
}

export function statusLabel(status: ProtocolStatus): string {
  return t(`proto.status.${status}`);
}

export type ProtocolLine =
  | { style: 'title'; text: string }
  | { style: 'heading'; text: string }
  | { style: 'item'; text: string; detail?: string }
  | { style: 'note'; text: string };

export interface ProtocolText {
  name: (memberId: string | null) => string;
  date: (iso: string | null) => string;
  projectTitle: string;
}

export function protocolLines(model: ProtocolModel, text: ProtocolText): ProtocolLine[] {
  const lines: ProtocolLine[] = [
    { style: 'title', text: t('proto.titel') },
    { style: 'note', text: `${text.projectTitle} · ${text.date(model.meeting.starts_at)}${model.meeting.location ? ` · ${model.meeting.location}` : ''}` },
    { style: 'heading', text: t('proto.beitraege', { n: model.contributions.length }) },
  ];
  if (model.contributions.length === 0) lines.push({ style: 'note', text: t('proto.keineBeitraege') });
  for (const entry of model.contributions) {
    lines.push({
      style: 'item',
      text: `${entry.item.title} – ${statusLabel(entry.status)}`,
      detail: `${t('proto.daumenNachrichten', { name: text.name(entry.item.author_id), daumen: entry.thumbs, nachrichten: entry.comments })}${entry.item.tags.length ? ` · ${entry.item.tags.map((tag) => `#${tag}`).join(' ')}` : ''}`,
    });
  }
  lines.push({ style: 'heading', text: t('proto.vortraege', { n: model.slots.length }) });
  if (model.slots.length === 0) lines.push({ style: 'note', text: t('proto.keineSlots') });
  model.slots.forEach((entry, index) => {
    lines.push({ style: 'item', text: t('proto.slot', { nr: index + 1, titel: entry.slot.title, min: entry.slot.duration_minutes }), detail: t('proto.daumen', { name: text.name(entry.slot.author_id), daumen: entry.thumbs }) });
  });
  lines.push({ style: 'heading', text: t('proto.neueKarten', { n: model.newIdeas.length }) });
  if (model.newIdeas.length === 0) lines.push({ style: 'note', text: t('proto.keineNeuenKarten') });
  for (const idea of model.newIdeas) {
    lines.push({ style: 'item', text: idea.title, detail: `${text.name(idea.author_id)} · ${text.date(idea.created_at)}` });
  }
  lines.push({ style: 'heading', text: t('proto.highlights') });
  if (model.highlights.length === 0) lines.push({ style: 'note', text: t('proto.keineHighlights') });
  for (const entry of model.highlights) {
    lines.push({ style: 'item', text: t('proto.zitat', { text: entry.message.body || t('allg.anhang') }), detail: t('proto.reaktionen', { name: text.name(entry.message.author_id), n: entry.reactions }) });
  }
  if (model.changes.length > 0) {
    lines.push({ style: 'heading', text: t('proto.terminaenderungen') });
    for (const change of model.changes) {
      lines.push({ style: 'item', text: t('proto.zitat', { text: change.reason }), detail: `${text.name(change.changed_by)} · ${text.date(change.changed_at)}` });
    }
  }
  return lines;
}

export function protocolMarkdown(lines: readonly ProtocolLine[]): string {
  return lines.map((line) => {
    switch (line.style) {
      case 'title': return `# ${line.text}\n`;
      case 'heading': return `\n## ${line.text}\n`;
      case 'note': return `${line.text}\n`;
      case 'item': return `- **${line.text}**${line.detail ? `  \n  ${line.detail}` : ''}`;
    }
  }).join('\n') + '\n';
}
