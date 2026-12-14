/**
 * Tägliche Sicherung: exportiert alle Tabellen als JSON in den privaten Bucket „backup“
 * (sicherung-JJJJ-MM-TT.json). Pro Tag entsteht genau eine Datei; ein zweiter Aufruf am selben Tag
 * überschreibt nichts. Ältere Sicherungen bleiben liegen.
 */
import { backupFileName } from '../_shared/regeln.ts';
import { json, preflight, serviceClient } from '../_shared/umgebung.ts';

Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  const client = serviceClient();
  const { data, error } = await client.rpc('export_snapshot');
  if (error) {
    console.error('Export fehlgeschlagen', error.message);
    return json({ ok: false, error: error.message }, 500);
  }
  const fileName = backupFileName(new Date());
  const body = new TextEncoder().encode(JSON.stringify(data));
  const upload = await client.storage.from('backup').upload(fileName, body, { contentType: 'application/json', upsert: false });
  if (upload.error) {
    if (/exists|duplicate/i.test(upload.error.message)) return json({ ok: true, status: 'vorhanden', file: fileName });
    console.error('Hochladen der Sicherung fehlgeschlagen', upload.error.message);
    return json({ ok: false, error: upload.error.message }, 500);
  }
  return json({ ok: true, status: 'gesichert', file: fileName, bytes: body.length });
});
