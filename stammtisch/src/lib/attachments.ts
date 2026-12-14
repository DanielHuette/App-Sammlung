import { sprache, t } from './i18n.svelte';
import type { AttachmentKind, DokumentArt } from './types';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ALLOWED: Record<string, AttachmentKind> = {
  'image/jpeg': 'bild', 'image/png': 'bild', 'image/webp': 'bild', 'image/gif': 'bild',
  'application/pdf': 'pdf',
  'text/plain': 'text', 'text/markdown': 'text',
  'audio/webm': 'audio', 'audio/mp4': 'audio', 'audio/mpeg': 'audio', 'audio/ogg': 'audio', 'audio/aac': 'audio', 'audio/x-m4a': 'audio',
};

export function baseMimeType(mimeType: string): string {
  return mimeType.split(';')[0]!.trim().toLowerCase();
}

export function attachmentKind(mimeType: string): AttachmentKind | null {
  return ALLOWED[baseMimeType(mimeType)] ?? null;
}

export class AttachmentError extends Error {}

export function checkAttachment(file: { size: number; type: string }): AttachmentKind {
  const kind = attachmentKind(file.type);
  if (!kind) throw new AttachmentError(t('att.erlaubt'));
  if (file.size <= 0) throw new AttachmentError(t('att.leer'));
  if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachmentError(t('att.zuGross'));
  return kind;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString(sprache.locale, { maximumFractionDigits: 1 })} MB`;
}

export function pickRecordingType(isSupported: (type: string) => boolean): string | null {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'].find(isSupported) ?? null;
}

const DOKUMENT_ARTEN: Record<string, DokumentArt> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'bild',
  'image/png': 'bild',
  'image/webp': 'bild',
  'text/plain': 'text',
  'text/markdown': 'text',
};

const ENDUNGEN: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
};

export interface DokumentInfo {
  kind: DokumentArt;
  mimeType: string;
  title: string;
}

export function checkDokument(file: { name: string; size: number; type: string }): DokumentInfo {
  const endung = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? '';
  const angegeben = baseMimeType(file.type);
  const mimeType = DOKUMENT_ARTEN[angegeben] ? angegeben : angegeben === 'text/x-markdown' ? 'text/markdown' : (ENDUNGEN[endung] ?? '');
  const kind = DOKUMENT_ARTEN[mimeType];
  if (!kind) throw new AttachmentError(t('att.erlaubtDok'));
  if (file.size <= 0) throw new AttachmentError(t('att.leer'));
  if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachmentError(t('att.zuGross'));
  return {
    kind,
    mimeType,
    title: file.name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Dokument',
  };
}

export const DOKUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,text/plain,text/markdown,.md,.markdown,.txt';
