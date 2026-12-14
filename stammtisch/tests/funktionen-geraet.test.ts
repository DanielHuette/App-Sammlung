import { beforeAll, describe, expect, it } from 'vitest';
import { checkPublicUrl, decodeEntities, isPrivateHost, LinkError, parseLinkPreview } from '../supabase/functions/_shared/linkvorschau.ts';
import { backupFileName, parseAnhangRequest, pushPayload, summarizeDeliveries, type PushEntry } from '../supabase/functions/_shared/regeln.ts';
import { attachmentKind, AttachmentError, checkAttachment, checkDokument, formatBytes, pickRecordingType } from '../src/lib/attachments';
import { sprache } from '../src/lib/i18n.svelte';
import { base64UrlToBytes, pushSituation, type PushEnvironment } from '../src/lib/push';

describe('Linkvorschau', () => {
  it('ruft keine internen Adressen ab', () => {
    for (const host of ['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.10', '172.20.0.1', '169.254.169.254', '[::1]', '[fd00::1]', 'router.local']) {
      expect(() => checkPublicUrl(`http://${host}/`), host).toThrow(LinkError);
    }
    expect(isPrivateHost('172.32.0.1')).toBe(false);
    expect(() => checkPublicUrl('ftp://example.org')).toThrow('Nur http- und https-Adressen.');
    expect(() => checkPublicUrl('https://user:pw@example.org')).toThrow(LinkError);
    expect(() => checkPublicUrl('https://example.org:8080/')).toThrow('Nur Standard-Ports.');
    expect(checkPublicUrl('https://example.org/a#b').toString()).toBe('https://example.org/a');
    expect(checkPublicUrl('http://127.0.0.1:54399/', true).hostname).toBe('127.0.0.1');
  });

  it('liest Open-Graph-Daten vor dem Titel und löst relative Bilder auf', () => {
    const html = `<html><head><title>Fallback</title><meta content="Stammtisch &amp; KI" property="og:title">
      <meta name='description' content='Treffen &#228;lterer &#x26; j&uuml;ngerer'><meta property="og:image" content="/bild.png">
      <meta property="og:site_name" content="Münster"></head></html>`;
    expect(parseLinkPreview(html, new URL('https://example.org/seite'))).toEqual({
      title: 'Stammtisch & KI', description: 'Treffen älterer & j&uuml;ngerer', imageUrl: 'https://example.org/bild.png', siteName: 'Münster',
    });
    expect(parseLinkPreview('<title> Nur  Titel </title>', new URL('https://www.example.org')).siteName).toBe('example.org');
    expect(parseLinkPreview('<meta property="og:image" content="javascript:alert(1)">', new URL('https://example.org')).imageUrl).toBeNull();
    expect(decodeEntities('&lt;b&gt; &#9731; &bogus;')).toBe('<b> ☃ &bogus;');
  });
});

describe('Regeln der Edge Functions', () => {
  it('benennt Sicherungen nach Berliner Datum', () => {
    expect(backupFileName(new Date('2026-10-31T23:30:00Z'))).toBe('sicherung-2026-11-01.json');
  });

  it('prüft Anhang-Anfragen', () => {
    expect(parseAnhangRequest({ action: 'laden', id: '49c076d9-16dd-4405-9337-f13ef7d917fd' })).not.toBeNull();
    expect(parseAnhangRequest({ action: 'loeschen', id: '49c076d9-16dd-4405-9337-f13ef7d917fd' })).toBeNull();
    expect(parseAnhangRequest({ action: 'laden', id: '../etc' })).toBeNull();
    expect(parseAnhangRequest(null)).toBeNull();
  });

  it('wertet Push-Zustellungen aus: zugestellt, abgemeldet, fehlgeschlagen', () => {
    const entry = (id: number, endpoints: string[]): PushEntry => ({
      id, title: 't', body: 'b', url: '#/chat', tag: 'x', subscriptions: endpoints.map((endpoint) => ({ endpoint, p256dh: 'p', auth: 'a' })),
    });
    const report = summarizeDeliveries([entry(1, ['a', 'b']), entry(2, ['c']), entry(3, ['d']), entry(4, [])], [
      { entryId: 1, endpoint: 'a', status: 201 }, { entryId: 1, endpoint: 'b', status: 410 },
      { entryId: 2, endpoint: 'c', status: 404 },
      { entryId: 3, endpoint: 'd', status: 0, error: 'timeout' },
    ]);
    expect(report).toEqual({ sent: [1, 2, 4], failed: [{ id: 3, error: 'Netz: timeout' }], gone: ['b', 'c'], delivered: ['a'] });
    expect(JSON.parse(pushPayload(entry(1, [])))).toEqual({ title: 't', body: 'b', url: '#/chat', tag: 'x' });
  });
});

describe('Anhänge', () => {
  beforeAll(() => sprache.setze('de'));

  it('erlaubt Bilder, PDF und Audio bis 10 MB', () => {
    expect(attachmentKind('audio/webm;codecs=opus')).toBe('audio');
    expect(checkAttachment({ size: 1000, type: 'application/pdf' })).toBe('pdf');
    expect(() => checkAttachment({ size: 10 * 1024 * 1024 + 1, type: 'image/png' })).toThrow('größer als 10 MB');
    expect(() => checkAttachment({ size: 10, type: 'application/zip' })).toThrow(AttachmentError);
    expect(formatBytes(1536)).toBe('2 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2,5 MB');
    expect(pickRecordingType((type) => type === 'audio/mp4')).toBe('audio/mp4');
  });

  it('erlaubt Textdateien als Anhang', () => {
    expect(attachmentKind('text/plain;charset=utf-8')).toBe('text');
    expect(checkAttachment({ size: 10, type: 'text/markdown' })).toBe('text');
  });
});

describe('Dokument-Karten', () => {
  const MB10 = 10 * 1024 * 1024;

  it.each([
    ['bericht.pdf', 'application/pdf', { kind: 'pdf', mimeType: 'application/pdf', title: 'bericht' }],
    ['foto.JPG', '', { kind: 'bild', mimeType: 'image/jpeg', title: 'foto' }],
    ['notiz.md', 'text/x-markdown', { kind: 'text', mimeType: 'text/markdown', title: 'notiz' }],
    ['liste.txt', 'application/octet-stream', { kind: 'text', mimeType: 'text/plain', title: 'liste' }],
    ['.txt', 'text/plain', { kind: 'text', mimeType: 'text/plain', title: 'Dokument' }],
  ])('erkennt %s', (name, type, erwartet) => {
    expect(checkDokument({ name, size: 1, type })).toEqual(erwartet);
  });

  it('kürzt den Titel auf 120 Zeichen', () => {
    expect(checkDokument({ name: `${'a'.repeat(121)}.pdf`, size: 1, type: 'application/pdf' }).title).toHaveLength(120);
  });

  it('lehnt andere Dateien, leere und zu große ab', () => {
    expect(() => checkDokument({ name: 'ton.mp3', size: 1, type: 'audio/mpeg' })).toThrow('Erlaubt sind PDF');
    expect(() => checkDokument({ name: 'a.pdf', size: 0, type: 'application/pdf' })).toThrow('leer');
    expect(checkDokument({ name: 'a.pdf', size: MB10, type: 'application/pdf' }).kind).toBe('pdf');
    expect(() => checkDokument({ name: 'a.pdf', size: MB10 + 1, type: 'application/pdf' })).toThrow('größer als 10 MB');
  });
});

describe('Push im Browser', () => {
  const base: PushEnvironment = {
    hasServiceWorker: true, hasPushManager: true, hasNotification: true, permission: 'default', isIos: false, isStandalone: false, subscribed: false, vapidKey: 'BAbc',
  };

  it('erkennt die Lage auf Android, iPhone und ohne Einrichtung', () => {
    expect(pushSituation(base)).toBe('moeglich');
    expect(pushSituation({ ...base, subscribed: true, permission: 'granted' })).toBe('aktiv');
    expect(pushSituation({ ...base, permission: 'denied' })).toBe('abgelehnt');
    expect(pushSituation({ ...base, isIos: true })).toBe('iphone-installieren');
    expect(pushSituation({ ...base, isIos: true, isStandalone: true })).toBe('moeglich');
    expect(pushSituation({ ...base, hasPushManager: false })).toBe('nicht-unterstuetzt');
    expect(pushSituation({ ...base, vapidKey: '' })).toBe('nicht-eingerichtet');
  });

  it('wandelt den VAPID-Schlüssel in Bytes', () => {
    expect([...base64UrlToBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
  });
});
