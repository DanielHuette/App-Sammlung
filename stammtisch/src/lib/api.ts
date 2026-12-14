import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig } from './config';
import { serverText, t } from './i18n.svelte';

export const TOKEN_HEADER = 'x-stammtisch-token';
const REQUEST_TIMEOUT_MS = 15_000;

export type FailureKind = 'network' | 'unauthorized' | 'rejected';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: FailureKind,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface PostgrestLikeError {
  message: string;
  code?: string;
}

const timedFetch: typeof fetch = (input, init) =>
  fetch(input, init?.signal ? init : { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

export function classifyError(error: PostgrestLikeError, status: number): ApiError {
  const code = error.code ?? '';
  if (status === 0 || status === 408 || status === 429 || status >= 500 || (!code && /fetch|network|abort|timeout|load failed/i.test(error.message))) {
    return new ApiError(t('api.keineVerbindung'), 'network', code);
  }
  if (code === '42501' && /Nicht angemeldet/.test(error.message)) {
    return new ApiError(serverText(error.message), 'unauthorized', code);
  }
  if (code === 'P0001' || code === 'P0002' || code === '42501') {
    return new ApiError(serverText(error.message), 'rejected', code);
  }
  if (code === '23514' || code === '22001') {
    return new ApiError(t('api.leerZuLang'), 'rejected', code);
  }
  if (code === '23505') {
    return new ApiError(t('api.gibtEsSchon'), 'rejected', code);
  }
  return new ApiError(t('api.nichtGespeichert', { fehler: serverText(error.message) }), 'rejected', code);
}

export type Filters = Record<string, string | readonly string[]>;

export class Api {
  readonly client: SupabaseClient;

  constructor(
    private readonly config: AppConfig,
    private readonly token: string | null,
  ) {
    this.client = createClient(config.supabaseUrl, config.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: token ? { [TOKEN_HEADER]: token } : {}, fetch: timedFetch },
    });
  }

  async callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await timedFetch(`${this.config.supabaseUrl}/functions/v1/${name}`, {
        method: 'POST',
        headers: { apikey: this.config.publishableKey, 'Content-Type': 'application/json', ...(this.token ? { [TOKEN_HEADER]: this.token } : {}) },
        body: JSON.stringify(body),
      });
    } catch (error) {
      throw classifyError({ message: String(error) }, 0);
    }
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      throw response.status >= 500 || response.status === 429
        ? new ApiError(t('store.keineVerbindungSpaeter'), 'network', String(response.status))
        : new ApiError(data.error ? serverText(data.error) : t('api.abgelehnt'), 'rejected', String(response.status));
    }
    return data;
  }

  async uploadSigned(url: string, file: Blob, contentType: string): Promise<void> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': contentType, 'x-upsert': 'true', apikey: this.config.publishableKey },
        body: file,
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw classifyError({ message: String(error) }, 0);
    }
    if (!response.ok) throw new ApiError(t('api.hochladenFehler', { status: response.status }), 'rejected', String(response.status));
  }

  async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
      const { data, error, status } = await this.client.rpc(fn, args);
      if (error) throw classifyError(error, status);
      return data as T;
    } catch (error) {
      throw error instanceof ApiError ? error : classifyError({ message: String(error) }, 0);
    }
  }

  async select<T>(table: string, columns = '*', filters: Filters = {}): Promise<T[]> {
    try {
      let query = this.client.from(table).select(columns);
      for (const [column, value] of Object.entries(filters)) {
        query = typeof value === 'string' ? query.eq(column, value) : query.in(column, [...value]);
      }
      const { data, error, status } = await query;
      if (error) throw classifyError(error, status);
      return (data ?? []) as T[];
    } catch (error) {
      throw error instanceof ApiError ? error : classifyError({ message: String(error) }, 0);
    }
  }

  subscribe(onChange: (table: string, id: string) => void, onStatus: (live: boolean) => void): RealtimeChannel {
    return this.client
      .channel('stammtisch')
      .on('broadcast', { event: 'change' }, ({ payload }) => {
        const table = typeof payload?.['t'] === 'string' ? payload['t'] : null;
        const id = payload?.['id'] == null ? null : String(payload['id']);
        if (table && id) onChange(table, id);
      })
      .subscribe((status) => onStatus(status === 'SUBSCRIBED'));
  }

  async close(): Promise<void> {
    await this.client.removeAllChannels();
  }
}
