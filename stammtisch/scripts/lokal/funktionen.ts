/**
 * Startet die echten Edge Functions (supabase/functions/<name>/index.ts) lokal unter Deno auf einem Port.
 * Deno.serve wird vor dem Laden ersetzt, damit jede Funktion ihren Handler hier registriert;
 * scripts/lokal/api.mjs reicht /functions/v1/<name> hierher weiter.
 *
 * Aufruf (aus dem Projektordner):
 *   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=lokal SUPABASE_SERVICE_ROLE_KEY=lokal-geheim \
 *   LINKVORSCHAU_INTERNE_ADRESSEN=ja deno run -A --config supabase/functions/deno.json scripts/lokal/funktionen.ts
 */
type Handler = (request: Request) => Response | Promise<Response>;

const NAMES = ['anhang', 'backup', 'linkvorschau', 'push'] as const;
const PORT = Number(Deno.env.get('LOKAL_FUNKTIONEN_PORT') ?? '54323');
const handlers = new Map<string, Handler>();
const realServe = Deno.serve.bind(Deno);

for (const name of NAMES) {
  (Deno as unknown as { serve: (handler: Handler) => unknown }).serve = (handler: Handler) => {
    handlers.set(name, handler);
    return { finished: Promise.resolve(), shutdown: () => Promise.resolve() };
  };
  await import(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url).href);
}

realServe({ port: PORT, hostname: '127.0.0.1', onListen: () => console.log(`Lokale Edge Functions: http://127.0.0.1:${PORT}`) }, (request) => {
  const name = new URL(request.url).pathname.replace(/^\/functions\/v1\//, '').split('/')[0] ?? '';
  const handler = handlers.get(name);
  return handler ? handler(request) : new Response('Unbekannte Funktion', { status: 404 });
});
