/**
 * Linkvorschau ohne Laufzeitabhängigkeiten: Adresse prüfen und Titel, Beschreibung und Bild aus HTML lesen.
 * Wird von der Edge Function „linkvorschau“ und der lokalen Prüfumgebung genutzt.
 */

export interface LinkPreview {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
}

export class LinkError extends Error {}

export const MAX_HTML_BYTES = 512 * 1024;

const PRIVATE_V4: [number, number][] = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8], [0xa9fe0000, 16],
  [0xac100000, 12], [0xc0a80000, 16], [0xc6120000, 15], [0xe0000000, 4], [0xf0000000, 4],
];

function ipv4ToNumber(host: string): number | null {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return null;
  return parts.reduce((sum, part) => sum * 256 + Number(part), 0);
}

/** Interne Adressen (eigener Rechner, Heimnetz, Cloud-Metadaten) werden nie abgerufen. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  const v4 = ipv4ToNumber(host);
  if (v4 !== null) {
    return PRIVATE_V4.some(([base, bits]) => (v4 >>> (32 - bits)) === (base >>> (32 - bits)));
  }
  if (host.includes(':')) {
    return host === '::' || host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)
      || host.startsWith('::ffff:');
  }
  return false;
}

/** Prüft eine Adresse aus einer Nachricht. allowPrivate nur für die lokale Prüfumgebung. */
export function checkPublicUrl(raw: string, allowPrivate = false): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new LinkError('Keine gültige Adresse.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new LinkError('Nur http- und https-Adressen.');
  if (url.username || url.password) throw new LinkError('Adressen mit Zugangsdaten werden nicht abgerufen.');
  if (url.port && !['80', '443'].includes(url.port) && !allowPrivate) throw new LinkError('Nur Standard-Ports.');
  if (!allowPrivate && isPrivateHost(url.hostname)) throw new LinkError('Interne Adressen werden nicht abgerufen.');
  url.hash = '';
  return url;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined | null, max: number): string | null {
  if (!value) return null;
  const text = decodeEntities(value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

function attributes(tag: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    map.set(match[1]!.toLowerCase(), match[3] ?? match[4] ?? match[5] ?? '');
  }
  return map;
}

/** Liest Open-Graph-, Twitter- und Standard-Metadaten aus dem Kopf einer Seite. */
export function parseLinkPreview(html: string, pageUrl: URL): LinkPreview {
  const head = html.slice(0, MAX_HTML_BYTES);
  const meta = new Map<string, string>();
  for (const match of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
    const content = attrs.get('content');
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  let imageUrl: string | null = null;
  const rawImage = meta.get('og:image') ?? meta.get('og:image:url') ?? meta.get('twitter:image');
  if (rawImage) {
    try {
      const resolved = new URL(decodeEntities(rawImage.trim()), pageUrl);
      if (resolved.protocol === 'https:' || resolved.protocol === 'http:') imageUrl = resolved.toString().slice(0, 2000);
    } catch {
      imageUrl = null;
    }
  }
  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, 300),
    description: clean(meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'), 600),
    imageUrl,
    siteName: clean(meta.get('og:site_name'), 120) ?? pageUrl.hostname.replace(/^www\./, ''),
  };
}
