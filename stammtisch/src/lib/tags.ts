export const MAX_TAGS = 6;
export const MAX_TAG_LENGTH = 24;

export function parseTags(input: string): string[] {
  return normalizeTags(input.split(/[,;\n]/));
}

export function normalizeTags(raw: readonly string[]): string[] {
  const seen: string[] = [];
  for (const entry of raw) {
    const tag = entry.trim().replace(/^#+/, '').trim().toLocaleLowerCase('de-DE').slice(0, MAX_TAG_LENGTH).trim();
    if (tag && !seen.includes(tag)) seen.push(tag);
    if (seen.length === MAX_TAGS) break;
  }
  return seen;
}

export const TAG_PALETTE = ['#b5651d', '#8a6d12', '#5d6b2c', '#9b3d2c', '#7a4f8a', '#2f6f62', '#a14d6b', '#6b5a2e'] as const;

export function tagColor(tag: string): string {
  let hash = 0;
  for (const char of tag) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return TAG_PALETTE[hash % TAG_PALETTE.length]!;
}

export interface TagCount {
  tag: string;
  count: number;
}

export function collectTags(items: readonly { tags: readonly string[]; deleted_at: string | null }[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deleted_at !== null) continue;
    for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'de'));
}

export function matchesTags(item: { tags: readonly string[] }, selected: readonly string[]): boolean {
  return selected.length === 0 || item.tags.some((tag) => selected.includes(tag));
}
