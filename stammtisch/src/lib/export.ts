import { linkLabel, t } from './i18n.svelte';
import { thumbsCount, visibleIdeas, visibleLinks } from './selectors';
import type { Idea, Snapshot } from './types';

export interface ExportContext {
  name: (memberId: string | null) => string;
  projectTitle: string;
  now: Date;
}

export function fileStamp(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function dokumentDatei(data: Snapshot, idea: Idea): string | null {
  return idea.kind === 'dokument'
    ? (data.attachments.find((attachment) => attachment.id === idea.attachment_id)?.file_name ?? t('isheet.datei'))
    : null;
}

export function ideasJson(data: Snapshot, context: ExportContext): string {
  const ideas = visibleIdeas(data.ideas);
  const links = visibleLinks(data.links, data.ideas);
  return JSON.stringify({
    exportiert_am: context.now.toISOString(),
    projekt: context.projectTitle,
    karten: ideas.map((idea) => ({
      id: idea.id, titel: idea.title, art: idea.kind === 'dokument' ? 'dokument' : 'text', text: idea.body, datei: dokumentDatei(data, idea), von: context.name(idea.author_id), schlagwoerter: idea.tags,
      baut_auf: idea.parent_id, angelegt: idea.created_at, geaendert: idea.updated_at, daumen: thumbsCount(data.reactions, { ideaId: idea.id }),
      position: data.positions.find((position) => position.idea_id === idea.id) ?? null,
    })),
    verknuepfungen: links.map((link) => ({ id: link.id, von: link.source_id, nach: link.target_id, beschriftung: link.label, angelegt_von: context.name(link.author_id) })),
  }, null, 2);
}

export function ideasMarkdown(data: Snapshot, context: ExportContext): string {
  const ideas = visibleIdeas(data.ideas).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const links = visibleLinks(data.links, data.ideas);
  const title = new Map(ideas.map((idea) => [idea.id, idea.title]));
  const parts = [
    `# ${t('export.ideennetz', { titel: context.projectTitle })}`,
    '',
    t('export.ideenStand', { stand: fileStamp(context.now), karten: ideas.length, links: links.length }),
  ];
  for (const idea of ideas) {
    parts.push('', `## ${idea.title}`, '');
    const meta = [t('allg.von', { name: context.name(idea.author_id) }), t('export.daumen', { n: thumbsCount(data.reactions, { ideaId: idea.id }) })];
    if (idea.tags.length) meta.push(idea.tags.map((tag) => `#${tag}`).join(' '));
    parts.push(`*${meta.join(' · ')}*`);
    const datei = dokumentDatei(data, idea);
    if (datei) parts.push('', t('export.dokument', { datei }));
    if (idea.body) parts.push('', idea.body);
    const outgoing = links.filter((link) => link.source_id === idea.id);
    if (outgoing.length) {
      parts.push('');
      for (const link of outgoing) parts.push(`- ${linkLabel(link.label) || t('link.haengt')} → ${title.get(link.target_id) ?? '?'}`);
    }
  }
  return `${parts.join('\n')}\n`;
}

function chatContext(data: Snapshot, message: Snapshot['messages'][number]): string | null {
  if (message.idea_id) return t('export.karte', { titel: data.ideas.find((idea) => idea.id === message.idea_id)?.title ?? '?' });
  if (message.contribution_id) return t('export.beitrag', { titel: data.contributions.find((item) => item.id === message.contribution_id)?.title ?? '?' });
  return null;
}

function visibleMessages(data: Snapshot) {
  return data.messages.filter((message) => message.deleted_at === null).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function chatJson(data: Snapshot, context: ExportContext): string {
  return JSON.stringify({
    exportiert_am: context.now.toISOString(),
    projekt: context.projectTitle,
    nachrichten: visibleMessages(data).map((message) => ({
      id: message.id, von: context.name(message.author_id), text: message.body, zeit: message.created_at, bearbeitet: message.edited_at,
      bezug: chatContext(data, message), antwort_auf: message.reply_to_id,
      anhang: data.attachments.find((attachment) => attachment.id === message.attachment_id)?.file_name ?? null,
      reaktionen: data.messageReactions.filter((reaction) => reaction.message_id === message.id && reaction.active)
        .map((reaction) => ({ emoji: reaction.emoji, von: context.name(reaction.member_id) })),
    })),
  }, null, 2);
}

export function chatMarkdown(data: Snapshot, context: ExportContext, formatTime: (iso: string) => string): string {
  const parts = [`# ${t('export.chat', { titel: context.projectTitle })}`, '', t('export.stand', { stand: fileStamp(context.now) }), ''];
  for (const message of visibleMessages(data)) {
    const reactions = data.messageReactions.filter((reaction) => reaction.message_id === message.id && reaction.active).map((reaction) => reaction.emoji);
    const attachment = data.attachments.find((entry) => entry.id === message.attachment_id);
    const context2 = chatContext(data, message);
    const head = `**${context.name(message.author_id)}** · ${formatTime(message.created_at)}${message.edited_at ? t('export.bearbeitet') : ''}${context2 ? ` · ${context2}` : ''}`;
    const body = [message.body, attachment ? t('export.anhang', { datei: attachment.file_name }) : ''].filter(Boolean).join(' ');
    parts.push(`${head}  \n${body}${reactions.length ? `  \n${reactions.join(' ')}` : ''}`, '');
  }
  return `${parts.join('\n')}\n`;
}

export function downloadFile(fileName: string, content: BlobPart, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
