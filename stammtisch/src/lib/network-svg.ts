import { t } from './i18n.svelte';
import type { Idea, IdeaLink } from './types';

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 92;
const PADDING = 48;
const CHARS_PER_LINE = 24;

export interface NetworkSvgInput {
  ideas: readonly Idea[];
  links: readonly IdeaLink[];
  position: (idea: Idea) => { x: number; y: number };
  author: (memberId: string) => string;
  color: (idea: Idea) => string;
  accent: string;
  title: string;
}

export function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!);
}

export function titleLines(title: string): string[] {
  const words = title.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= CHARS_PER_LINE) line = candidate;
    else {
      if (line) lines.push(line);
      line = word.length > CHARS_PER_LINE ? `${word.slice(0, CHARS_PER_LINE - 1)}…` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 3) return [...lines.slice(0, 2), `${lines[2]!.slice(0, CHARS_PER_LINE - 1)}…`];
  return lines;
}

export function buildNetworkSvg(input: NetworkSvgInput): { svg: string; width: number; height: number } {
  const placed = input.ideas.map((idea) => ({ idea, ...input.position(idea) }));
  const minX = Math.min(0, ...placed.map((node) => node.x)) - PADDING;
  const minY = Math.min(0, ...placed.map((node) => node.y)) - PADDING - 40;
  const maxX = Math.max(NODE_WIDTH, ...placed.map((node) => node.x + NODE_WIDTH)) + PADDING;
  const maxY = Math.max(NODE_HEIGHT, ...placed.map((node) => node.y + NODE_HEIGHT)) + PADDING;
  const width = Math.round(maxX - minX);
  const height = Math.round(maxY - minY);
  const byId = new Map(placed.map((node) => [node.idea.id, node]));
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}">`,
    `<defs><marker id="pfeil" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${input.accent}"/></marker></defs>`,
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#fbf3e4"/>`,
    `<text x="${minX + PADDING}" y="${minY + PADDING}" font-family="Georgia, serif" font-size="22" font-weight="600" fill="#3d2a18">${escapeXml(input.title)}</text>`,
  ];
  for (const link of input.links) {
    const source = byId.get(link.source_id);
    const target = byId.get(link.target_id);
    if (!source || !target) continue;
    const x1 = source.x + NODE_WIDTH / 2, y1 = source.y + NODE_HEIGHT;
    const x2 = target.x + NODE_WIDTH / 2, y2 = target.y;
    parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${input.accent}" stroke-width="2" marker-end="url(#pfeil)"/>`);
    if (link.label) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const w = Math.max(40, link.label.length * 7 + 14);
      parts.push(`<rect x="${mx - w / 2}" y="${my - 11}" width="${w}" height="22" rx="8" fill="#fffdf8" stroke="#ead7b6"/>`);
      parts.push(`<text x="${mx}" y="${my + 4}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" font-weight="600" fill="#3d2a18">${escapeXml(link.label)}</text>`);
    }
  }
  for (const node of placed) {
    const lines = titleLines(node.idea.title);
    parts.push(`<rect x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="14" fill="#fffdf8" stroke="#d9bd8f"/>`);
    parts.push(`<rect x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="5" rx="2" fill="${input.color(node.idea)}"/>`);
    lines.forEach((line, index) => {
      parts.push(`<text x="${node.x + 12}" y="${node.y + 26 + index * 18}" font-family="Georgia, serif" font-size="15" font-weight="600" fill="#3d2a18">${escapeXml(line)}</text>`);
    });
    parts.push(`<text x="${node.x + 12}" y="${node.y + NODE_HEIGHT - 10}" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="#715540">${escapeXml(input.author(node.idea.author_id))}</text>`);
  }
  parts.push('</svg>');
  return { svg: parts.join(''), width, height };
}

export async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const scale = Math.max(0.5, Math.min(2, 8000 / Math.max(width, height)));
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(t('nsvg.bild')));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t('nsvg.canvas'));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(t('nsvg.png')))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
