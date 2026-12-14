export interface Named {
  id: string;
  display_name: string;
}

function isBoundary(char: string | undefined): boolean {
  return char === undefined || !/[\p{L}\p{N}_-]/u.test(char);
}

export function extractMentions(text: string, members: readonly Named[]): string[] {
  const byLength = [...members].sort((a, b) => b.display_name.length - a.display_name.length);
  const lower = text.toLocaleLowerCase('de-DE');
  const found: string[] = [];
  for (let index = lower.indexOf('@'); index !== -1; index = lower.indexOf('@', index + 1)) {
    if (!isBoundary(lower[index - 1])) continue;
    const match = byLength.find((member) => {
      const name = member.display_name.toLocaleLowerCase('de-DE');
      return lower.startsWith(name, index + 1) && isBoundary(lower[index + 1 + name.length]);
    });
    if (match && !found.includes(match.id)) found.push(match.id);
  }
  return found;
}

export interface MentionQuery {
  start: number;
  query: string;
}

export function mentionQuery(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1 || !isBoundary(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > 30 || /\n/.test(query) || /\s{2}/.test(query)) return null;
  return { start: at, query };
}

export function suggestMembers(members: readonly Named[], query: string, excludeId: string | null, limit = 6): Named[] {
  const needle = query.trim().toLocaleLowerCase('de-DE');
  return members
    .filter((member) => member.id !== excludeId && member.display_name.toLocaleLowerCase('de-DE').startsWith(needle))
    .sort((a, b) => a.display_name.localeCompare(b.display_name, 'de'))
    .slice(0, limit);
}

export function applyMention(text: string, start: number, caret: number, name: string): { text: string; caret: number } {
  const inserted = `@${name} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

export type Segment = { kind: 'text'; text: string } | { kind: 'mention'; text: string; memberId: string } | { kind: 'link'; text: string; href: string };

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;

export function segmentText(text: string, members: readonly Named[]): Segment[] {
  const byLength = [...members].sort((a, b) => b.display_name.length - a.display_name.length);
  const marks: { start: number; end: number; segment: Segment }[] = [];
  for (const match of text.matchAll(URL_PATTERN)) {
    marks.push({ start: match.index, end: match.index + match[0].length, segment: { kind: 'link', text: match[0], href: match[0] } });
  }
  const lower = text.toLocaleLowerCase('de-DE');
  for (let index = lower.indexOf('@'); index !== -1; index = lower.indexOf('@', index + 1)) {
    if (!isBoundary(lower[index - 1]) || marks.some((mark) => index >= mark.start && index < mark.end)) continue;
    const member = byLength.find((candidate) => {
      const name = candidate.display_name.toLocaleLowerCase('de-DE');
      return lower.startsWith(name, index + 1) && isBoundary(lower[index + 1 + name.length]);
    });
    if (member) {
      const end = index + 1 + member.display_name.length;
      marks.push({ start: index, end, segment: { kind: 'mention', text: text.slice(index, end), memberId: member.id } });
    }
  }
  marks.sort((a, b) => a.start - b.start);
  const segments: Segment[] = [];
  let cursor = 0;
  for (const mark of marks) {
    if (mark.start < cursor) continue;
    if (mark.start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, mark.start) });
    segments.push(mark.segment);
    cursor = mark.end;
  }
  if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) });
  return segments;
}

export function findUrls(text: string): string[] {
  return [...new Set([...text.matchAll(URL_PATTERN)].map((match) => match[0]))];
}
