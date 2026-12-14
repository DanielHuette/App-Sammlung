/** Reine Regeln der Edge Functions (ohne Deno-Abhängigkeiten, mit Vitest geprüft). */

/** Dateiname der täglichen Sicherung nach Berliner Datum, z. B. sicherung-2026-10-31.json. */
export function backupFileName(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `sicherung-${get('year')}-${get('month')}-${get('day')}.json`;
}

export type AnhangAction = 'hochladen' | 'laden';

export interface AnhangRequest {
  action: AnhangAction;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAnhangRequest(body: unknown): AnhangRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { action, id } = body as Record<string, unknown>;
  if ((action !== 'hochladen' && action !== 'laden') || typeof id !== 'string' || !UUID.test(id)) return null;
  return { action, id };
}

export interface PushEntry {
  id: number;
  title: string;
  body: string;
  url: string;
  tag: string;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
}

export interface DeliveryAttempt {
  entryId: number;
  endpoint: string;
  /** HTTP-Status des Push-Dienstes; 0 bei Netzfehler. */
  status: number;
  error?: string;
}

export interface PushReport {
  sent: number[];
  failed: { id: number; error: string }[];
  gone: string[];
  delivered: string[];
}

/**
 * Wertet die Zustellversuche aus. Ein Eintrag gilt als erledigt, wenn mindestens ein Gerät ihn angenommen hat
 * oder kein aktives Gerät mehr übrig ist. 404/410 bedeuten: Gerät abgemeldet, wird abgeschaltet.
 */
export function summarizeDeliveries(entries: readonly PushEntry[], attempts: readonly DeliveryAttempt[]): PushReport {
  const report: PushReport = { sent: [], failed: [], gone: [], delivered: [] };
  for (const entry of entries) {
    const mine = attempts.filter((attempt) => attempt.entryId === entry.id);
    const ok = mine.filter((attempt) => attempt.status >= 200 && attempt.status < 300);
    const gone = mine.filter((attempt) => attempt.status === 404 || attempt.status === 410);
    report.delivered.push(...ok.map((attempt) => attempt.endpoint));
    report.gone.push(...gone.map((attempt) => attempt.endpoint));
    if (ok.length > 0 || mine.length === gone.length) {
      report.sent.push(entry.id);
    } else {
      const errors = mine.filter((attempt) => !ok.includes(attempt) && !gone.includes(attempt));
      report.failed.push({ id: entry.id, error: errors.map((attempt) => `${attempt.status || 'Netz'}: ${attempt.error ?? ''}`.trim()).join('; ') });
    }
  }
  report.gone = [...new Set(report.gone)];
  report.delivered = [...new Set(report.delivered)];
  return report;
}

export function pushPayload(entry: PushEntry): string {
  return JSON.stringify({ title: entry.title, body: entry.body, url: entry.url, tag: entry.tag });
}
