/**
 * Lokale Nachbildung der Supabase-Datenschnittstelle (PostgREST) für Tests.
 *
 * Bildet nur ab, was die App und die Edge Functions nutzen:
 *   GET /rest/v1/<tabelle> mit select, eq, in, is, order und POST /rest/v1/rpc/<funktion>
 *   Speicher: signierte Upload- und Download-Adressen, Hochladen in einen Bucket (Dateien in LOKAL_SPEICHER)
 *   /functions/v1/<name>: weitergereicht an scripts/lokal/funktionen.ts (die echten Edge Functions unter Deno)
 * Jede Datenbankanfrage läuft wie bei PostgREST in einer eigenen Transaktion mit der Rolle anon
 * (mit dem lokalen geheimen Schlüssel: service_role) und den Kopfzeilen in request.headers, damit die
 * echten Zugriffsregeln und Auslöser der Migrationen greifen. Realtime gibt es lokal nicht;
 * die App fällt dann auf regelmäßiges Nachladen zurück.
 *
 * Aufruf: node scripts/lokal/api.mjs   (Port über LOKAL_API_PORT, Datenbank über LOKAL_DB_URL)
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import pg from 'pg';

const PORT = Number(process.env.LOKAL_API_PORT ?? 54321);
const DB_URL = process.env.LOKAL_DB_URL ?? 'postgres://authenticator:lokal@127.0.0.1:54322/stammtisch';
const IDENT = /^[a-z_][a-z0-9_]*$/;
const SECRET_KEY = process.env.LOKAL_GEHEIM ?? 'lokal-geheim';
const FUNCTIONS = process.env.LOKAL_FUNKTIONEN ?? 'http://127.0.0.1:54323';
const STORAGE_DIR = process.env.LOKAL_SPEICHER ?? join(tmpdir(), 'stammtisch-speicher');
const pool = new pg.Pool({ connectionString: DB_URL, max: 10 });
// Neustart der lokalen Datenbank beendet ruhende Verbindungen; der Pool baut sie neu auf.
pool.on('error', (error) => process.stderr.write(`Datenbankverbindung getrennt: ${error.message}\n`));
/** Signierte Speicher-Adressen: token → { bucket, path, upload } */
const signedTokens = new Map();

const STATUS_BY_CODE = { P0001: 400, P0002: 404, 42501: 401, 42883: 404, '42P01': 404, 23505: 409, 23503: 409 };

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function ident(name) {
  if (!IDENT.test(name)) throw new RequestError(400, `Ungültiger Name: ${name}`);
  return `"${name}"`;
}

function parseList(raw) {
  const inner = raw.replace(/^\(/, '').replace(/\)$/, '');
  return inner === '' ? [] : inner.split(',').map((part) => part.trim().replace(/^"(.*)"$/, '$1'));
}

function buildSelect(table, params) {
  const values = [];
  const where = [];
  let columns = '*';
  let order = '';
  for (const [key, raw] of params) {
    if (key === 'select') {
      columns = raw === '*' ? '*' : raw.split(',').map((c) => ident(c.trim())).join(', ');
    } else if (key === 'order') {
      order = ' order by ' + raw.split(',').map((part) => {
        const [col, dir] = part.split('.');
        return `${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}`;
      }).join(', ');
    } else if (key === 'limit' || key === 'offset') {
      continue;
    } else {
      const dot = raw.indexOf('.');
      const op = raw.slice(0, dot);
      const value = raw.slice(dot + 1);
      const column = ident(key);
      if (op === 'is') {
        if (!['null', 'true', 'false'].includes(value)) throw new RequestError(400, 'is erwartet null, true oder false');
        where.push(`${column} is ${value}`);
      } else if (op === 'in') {
        values.push(parseList(value));
        where.push(`${column}::text = any ($${values.length}::text[])`);
      } else {
        const sqlOp = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
        if (!sqlOp) throw new RequestError(400, `Unbekannter Filter: ${op}`);
        values.push(value);
        where.push(`${column}::text ${sqlOp} $${values.length}::text`);
      }
    }
  }
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';
  const sql = `select coalesce(json_agg(t), '[]'::json) as result from (select ${columns} from public.${ident(table)}${whereSql}${order}) t`;
  return { sql, values };
}

function buildRpc(fn, args) {
  const entries = Object.entries(args ?? {});
  const values = entries.map(([, value]) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? JSON.stringify(value) : value,
  );
  const named = entries.map(([key], index) => `${ident(key)} => $${index + 1}`).join(', ');
  return { sql: `select public.${ident(fn)}(${named}) as result`, values };
}

function isService(headers) {
  return headers.apikey === SECRET_KEY;
}

async function runAsAnon(headers, method, statement) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      "select set_config('role', $3, true), set_config('request.headers', $1, true), set_config('request.method', $2, true)",
      [JSON.stringify(headers), method, isService(headers) ? 'service_role' : 'anon'],
    );
    const result = await client.query(statement.sql, statement.values);
    await client.query('commit');
    return result.rows[0]?.result ?? null;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

function readRaw(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

async function readBody(request) {
  return (await readRaw(request)).toString('utf8');
}

function storageFile(bucket, path) {
  const safe = normalize(`${bucket}/${decodeURIComponent(path)}`);
  if (safe.startsWith('..') || safe.includes('/../')) throw new RequestError(400, 'Ungültiger Pfad');
  return join(STORAGE_DIR, safe);
}

/** Nachbildung der Supabase-Speicherschnittstelle, soweit Edge Functions und App sie nutzen. */
async function handleStorage(request, response, url, headers) {
  const route = /^\/storage\/v1\/object\/(upload\/sign\/|sign\/)?([a-z_-]+)\/(.+)$/.exec(url.pathname);
  if (!route) return send(response, 404, { statusCode: '404', error: 'not_found', message: 'Nicht gefunden' });
  const [, mode, bucket, path] = route;
  const file = storageFile(bucket, path);
  if (mode && request.method === 'POST') {
    if (!isService(headers)) return send(response, 403, { statusCode: '403', error: 'Unauthorized', message: 'Nur mit geheimem Schlüssel' });
    const token = randomBytes(24).toString('hex');
    signedTokens.set(token, { bucket, path, upload: mode.startsWith('upload') });
    const signed = `/object/${mode}${bucket}/${path}?token=${token}`;
    return send(response, 200, mode.startsWith('upload') ? { url: signed } : { signedURL: signed });
  }
  if (mode) {
    const grant = signedTokens.get(url.searchParams.get('token') ?? '');
    if (!grant || grant.bucket !== bucket || grant.path !== path || grant.upload !== (request.method === 'PUT')) {
      return send(response, 400, { statusCode: '400', error: 'InvalidSignature', message: 'Signatur ungültig' });
    }
    if (request.method === 'PUT') {
      const body = await readRaw(request);
      if (body.length > 10 * 1024 * 1024) return send(response, 413, { statusCode: '413', error: 'Payload too large', message: 'Zu groß' });
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      await writeFile(`${file}.typ`, headers['content-type'] ?? 'application/octet-stream');
      return send(response, 200, { Key: `${bucket}/${path}` });
    }
    try {
      const [body, type] = await Promise.all([readFile(file), readFile(`${file}.typ`, 'utf8')]);
      response.writeHead(200, { 'content-type': type, 'content-length': body.length, 'access-control-allow-origin': '*' });
      return response.end(body);
    } catch {
      return send(response, 404, { statusCode: '404', error: 'not_found', message: 'Datei fehlt' });
    }
  }
  if (request.method === 'POST') {
    if (!isService(headers)) return send(response, 403, { statusCode: '403', error: 'Unauthorized', message: 'Nur mit geheimem Schlüssel' });
    const exists = await stat(file).then(() => true, () => false);
    if (exists && headers['x-upsert'] !== 'true') {
      return send(response, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, await readRaw(request));
    await writeFile(`${file}.typ`, headers['content-type'] ?? 'application/octet-stream');
    return send(response, 200, { Key: `${bucket}/${path}`, Id: path });
  }
  return send(response, 405, { statusCode: '405', error: 'method', message: 'Nicht unterstützt' });
}

/** Reicht Aufrufe an die lokal unter Deno laufenden Edge Functions weiter. */
async function proxyFunction(request, response, url) {
  try {
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await readRaw(request);
    const forwarded = await fetch(`${FUNCTIONS}${url.pathname}${url.search}`, {
      method: request.method,
      headers: Object.fromEntries(Object.entries(request.headers).filter(([key]) => !['host', 'connection', 'content-length'].includes(key))),
      body,
    });
    const buffer = Buffer.from(await forwarded.arrayBuffer());
    // fetch hat den Inhalt bereits entpackt; Kodierungs- und Längenangaben würden nicht mehr stimmen.
    const headers = Object.fromEntries([...forwarded.headers.entries()].filter(([key]) => !['content-encoding', 'content-length', 'transfer-encoding'].includes(key)));
    response.writeHead(forwarded.status, headers);
    return response.end(buffer);
  } catch (error) {
    return send(response, 502, { error: `Edge Functions lokal nicht erreichbar: ${error.message}` });
  }
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

const server = http.createServer(async (request, response) => {
  response.setHeader('access-control-allow-origin', '*');
  response.setHeader('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
  response.setHeader('access-control-allow-headers', request.headers['access-control-request-headers'] ?? '*');
  if (request.method === 'OPTIONS') return send(response, 204);

  const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
  const headers = { ...request.headers, 'x-forwarded-for': request.headers['x-forwarded-for'] ?? request.socket.remoteAddress };
  try {
    if (url.pathname.startsWith('/functions/v1/')) return await proxyFunction(request, response, url);
    if (url.pathname.startsWith('/storage/v1/')) return await handleStorage(request, response, url, headers);
    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
    const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (rpc && request.method === 'POST') {
      const raw = await readBody(request);
      return send(response, 200, await runAsAnon(headers, 'POST', buildRpc(rpc[1], raw ? JSON.parse(raw) : {})));
    }
    if (table && request.method === 'GET') {
      return send(response, 200, await runAsAnon(headers, 'GET', buildSelect(table[1], url.searchParams)));
    }
    if (url.pathname === '/rest/v1/' || url.pathname === '/health') return send(response, 200, { ok: true });
    return send(response, 404, { code: 'PGRST', message: 'Nicht gefunden', details: null, hint: null });
  } catch (error) {
    if (error instanceof RequestError) {
      return send(response, error.status, { code: 'PGRST100', message: error.message, details: null, hint: null });
    }
    const status = STATUS_BY_CODE[error.code] ?? (String(error.code ?? '').startsWith('2') ? 400 : 500);
    return send(response, status, { code: error.code ?? '', message: error.message, details: error.detail ?? null, hint: error.hint ?? null });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`Lokale Schnittstelle: http://127.0.0.1:${PORT}\n`);
});
