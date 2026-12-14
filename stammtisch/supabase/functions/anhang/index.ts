/**
 * Anhänge: gibt Teilnehmern zeitlich begrenzte Adressen für den privaten Bucket „anhaenge“.
 *   { action: 'hochladen', id }  nur der Ersteller, nur solange die Datei noch fehlt → signierte Upload-Adresse
 *   { action: 'laden', id }      alle Teilnehmer → signierte Download-Adresse (1 Stunde gültig)
 * Ob der Aufrufer Teilnehmer ist, entscheidet die Datenbank anhand der Kopfzeile x-stammtisch-token.
 */
import { parseAnhangRequest } from '../_shared/regeln.ts';
import { json, preflight, rpcAsMember, serviceClient } from '../_shared/umgebung.ts';

interface Access {
  path: string;
  mine: boolean;
  uploaded: boolean;
}

Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const parsed = parseAnhangRequest(await request.json().catch(() => null));
  if (!parsed) return json({ error: 'Ungültige Anfrage.' }, 400);

  const access = await rpcAsMember<Access>(request, 'attachment_access', { p_id: parsed.id });
  if (access.status !== 200 || !access.data) return json({ error: access.message ?? 'Kein Zugriff.' }, access.status === 404 ? 404 : 403);

  const bucket = serviceClient().storage.from('anhaenge');
  if (parsed.action === 'hochladen') {
    if (!access.data.mine) return json({ error: 'Nur der Ersteller lädt hoch.' }, 403);
    if (access.data.uploaded) return json({ error: 'Die Datei ist bereits hochgeladen.' }, 409);
    const { data, error } = await bucket.createSignedUploadUrl(access.data.path, { upsert: true });
    if (error) return json({ error: error.message }, 500);
    return json({ url: data.signedUrl });
  }
  const { data, error } = await bucket.createSignedUrl(access.data.path, 3600);
  if (error) return json({ error: error.message }, 500);
  return json({ url: data.signedUrl });
});
