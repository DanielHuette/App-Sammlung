/**
 * Laufzeit-Helfer der Edge Functions (Deno): Schlüssel aus der Umgebung, Antworten, Aufrufe der Datenschnittstelle.
 * Neue Projekte liefern SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS, ältere SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

export const TOKEN_HEADER = 'x-stammtisch-token';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': `authorization, apikey, content-type, x-client-info, ${TOKEN_HEADER}`,
  'Access-Control-Max-Age': '86400',
};

function keyFromJson(name: string): string | undefined {
  const raw = Deno.env.get(name);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed['default'] ?? Object.values(parsed)[0];
  } catch {
    return undefined;
  }
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Umgebungsvariable ${name} fehlt.`);
  return value;
}

export function supabaseUrl(): string {
  return required(Deno.env.get('SUPABASE_URL'), 'SUPABASE_URL');
}

export function secretKey(): string {
  return required(keyFromJson('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), 'SUPABASE_SECRET_KEYS');
}

export function publishableKey(): string {
  return required(keyFromJson('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY'), 'SUPABASE_PUBLISHABLE_KEYS');
}

export function serviceClient(): SupabaseClient {
  return createClient(supabaseUrl(), secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });
}

export function preflight(request: Request): Response | null {
  return request.method === 'OPTIONS' ? new Response(null, { status: 204, headers: CORS_HEADERS }) : null;
}

/**
 * Ruft eine Datenbankfunktion mit dem Teilnehmer-Token des Aufrufers auf (Rolle anon, Zugriffsregeln greifen).
 * Damit prüfen die Funktionen „anhang“ und „linkvorschau“, ob der Aufrufer Teilnehmer ist.
 */
export async function rpcAsMember<T>(request: Request, fn: string, args: Record<string, unknown>): Promise<{ status: number; data: T | null; message?: string }> {
  const token = request.headers.get(TOKEN_HEADER) ?? '';
  if (!/^[0-9a-f]{64}$/.test(token)) return { status: 401, data: null, message: 'Nicht angemeldet.' };
  const key = publishableKey();
  const response = await fetch(`${supabaseUrl()}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', [TOKEN_HEADER]: token },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!response.ok) return { status: response.status, data: null, message: parsed?.message ?? 'Abgelehnt.' };
  return { status: 200, data: parsed as T };
}
