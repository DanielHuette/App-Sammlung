/**
 * Web-Push-Versand: arbeitet die Warteschlange private.push_outbox ab (befüllt durch Auslöser in der Datenbank).
 * Der Aufruf selbst braucht keine Berechtigung: er verschickt nur, was ohnehin fällig ist.
 * Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (z. B. mailto:adresse@beispiel.de).
 */
// @deno-types="npm:@types/web-push@3.6.4"
import webpush from 'npm:web-push@3.6.7';
import { pushPayload, summarizeDeliveries, type DeliveryAttempt, type PushEntry } from '../_shared/regeln.ts';
import { json, preflight, serviceClient } from '../_shared/umgebung.ts';

const MAX_ROUNDS = 5;

function configureVapid(): void {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const subject = Deno.env.get('VAPID_SUBJECT');
  if (!publicKey || !privateKey || !subject) throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY oder VAPID_SUBJECT fehlt.');
  webpush.setVapidDetails(subject, publicKey, privateKey);
}

async function deliver(entry: PushEntry): Promise<DeliveryAttempt[]> {
  const payload = pushPayload(entry);
  return Promise.all(entry.subscriptions.map(async (subscription) => {
    try {
      const result = await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload,
        { TTL: 86400, urgency: 'normal', topic: entry.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) },
      );
      return { entryId: entry.id, endpoint: subscription.endpoint, status: result.statusCode };
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode ?? 0;
      return { entryId: entry.id, endpoint: subscription.endpoint, status, error: String((error as Error).message).slice(0, 200) };
    }
  }));
}

Deno.serve(async (request) => {
  const early = preflight(request);
  if (early) return early;
  try {
    configureVapid();
  } catch (error) {
    console.error((error as Error).message);
    return json({ ok: false, error: (error as Error).message }, 500);
  }
  const client = serviceClient();
  let total = 0;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const { data, error } = await client.rpc('push_claim_batch', { p_limit: 50 });
    if (error) return json({ ok: false, error: error.message }, 500);
    const entries = (data ?? []) as PushEntry[];
    if (entries.length === 0) break;
    const attempts = (await Promise.all(entries.map(deliver))).flat();
    const report = summarizeDeliveries(entries, attempts);
    const { error: reportError } = await client.rpc('push_report', {
      p_sent: report.sent, p_failed: report.failed, p_gone: report.gone, p_delivered: report.delivered,
    });
    if (reportError) return json({ ok: false, error: reportError.message }, 500);
    total += report.sent.length;
  }
  return json({ ok: true, sent: total });
});
