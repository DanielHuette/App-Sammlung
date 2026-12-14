/**
 * Linkvorschau: holt Titel, Beschreibung und Bild einer Adresse und speichert das Ergebnis in public.link_previews.
 * Nur für Teilnehmer (Kopfzeile x-stammtisch-token). Interne Adressen werden nicht abgerufen; jede Weiterleitung
 * wird erneut geprüft. Gespeicherte Vorschauen sind 7 Tage gültig.
 */
import { checkPublicUrl, LinkError, MAX_HTML_BYTES, parseLinkPreview, type LinkPreview } from '../_shared/linkvorschau.ts';
import { json, preflight, rpcAsMember, serviceClient } from '../_shared/umgebung.ts';

const MAX_REDIRECTS = 3;
const CACHE_DAYS = 7;
/** Nur für die lokale Prüfumgebung: erlaubt Adressen wie 127.0.0.1. Im Supabase-Projekt nie setzen. */
const ALLOW_PRIVATE = Deno.env.get('LINKVORSCHAU_INTERNE_ADRESSEN') === 'ja';

async function fetchHtml(start: URL): Promise<{ html: string; url: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(url, {
      redirect: 'manual',
      headers: { 'User-Agent': 'KI-Stammtisch-Muenster-Linkvorschau/1.0', Accept: 'text/html' },
      signal: AbortSignal.timeout(6000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new LinkError('Weiterleitung ohne Ziel.');
      url = checkPublicUrl(new URL(location, url).toString(), ALLOW_PRIVATE);
      continue;
    }
    if (!response.ok) throw new LinkError(`Seite antwortet mit ${response.status}.`);
    if (!(response.headers.get('content-type') ?? '').includes('text/html')) {
      await response.body?.cancel();
      return { html: '', url };
    }
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader && size < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.length;
    }
    await reader?.cancel();
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk.subarray(0, Math.min(chunk.length, size - offset)), offset);
      offset += chunk.length;
    }
    return { html: new TextDecoder().decode(bytes), url };
  }
  throw new LinkError('Zu viele Weiterleitungen.');
}

Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const member = await rpcAsMember<Record<string, unknown> | null>(request, 'session_info', {});
  if (member.status !== 200 || !member.data) return json({ error: 'Nur für Teilnehmer.' }, 401);

  let target: URL;
  try {
    const body = (await request.json()) as { url?: unknown };
    target = checkPublicUrl(String(body.url ?? ''), ALLOW_PRIVATE);
  } catch (error) {
    return json({ error: error instanceof LinkError ? error.message : 'Ungültige Anfrage.' }, 400);
  }

  const client = serviceClient();
  const cached = await client.from('link_previews').select('*').eq('url', target.toString()).limit(1);
  const hit = cached.data?.[0] as { fetched_at: string } | undefined;
  if (hit && Date.now() - new Date(hit.fetched_at).getTime() < CACHE_DAYS * 86_400_000) {
    return json(hit);
  }

  let preview: LinkPreview = { title: null, description: null, imageUrl: null, siteName: target.hostname };
  let status: 'ok' | 'fehler' = 'ok';
  try {
    const page = await fetchHtml(target);
    preview = parseLinkPreview(page.html, page.url);
  } catch (error) {
    status = 'fehler';
    console.warn('Linkvorschau nicht möglich', target.hostname, (error as Error).message);
  }
  const stored = await client.rpc('store_link_preview', {
    p_url: target.toString(), p_title: preview.title, p_description: preview.description,
    p_image_url: preview.imageUrl, p_site_name: preview.siteName, p_status: status,
  });
  if (stored.error) return json({ error: stored.error.message }, 500);
  return json(stored.data);
});
