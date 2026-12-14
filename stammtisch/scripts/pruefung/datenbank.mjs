import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = process.env.LOKAL_PGPORT ?? '54322';
const ADMIN = `postgres://postgres@127.0.0.1:${PORT}`;
const results = [];

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
}

function psql(database, args) {
  execFileSync('psql', ['-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-d', database, ...args], { stdio: 'pipe' });
}

async function pushChecks(db) {
  await db.query(
    `insert into public.messages (author_id, body, mentions)
     select a.id, 'Hallo @Bob', array[b.id] from public.members a, public.members b
     where a.display_name = 'Alice' and b.display_name = 'Bob'`,
  );
  const outbox = (await db.query(
    `select m.display_name as recipient, o.title, o.url from private.push_outbox o join public.members m on m.id = o.member_id order by o.id`,
  )).rows;
  check('Push bei Erwähnung (nur an Geräte-Besitzer)', outbox.some((row) => row.recipient === 'Bob' && row.title === 'Alice hat dich erwähnt'));
  check('Kein Push an den Absender selbst', !outbox.some((row) => row.recipient === 'Alice'));

  const [bob] = (await db.query(`select id from public.members where display_name = 'Bob'`)).rows;
  const [alice] = (await db.query(`select id from public.members where display_name = 'Alice'`)).rows;
  await db.query(`insert into private.push_subscriptions (member_id, endpoint, p256dh, auth) values ($1, 'https://push.example.org/alice', repeat('B', 87), repeat('a', 22))`, [alice.id]);
  await db.query(
    `insert into public.messages (author_id, body, reply_to_id) values ($1, 'Antwort an Bob', (select id from public.messages where author_id = $2 order by created_at limit 1))`,
    [alice.id, bob.id],
  );
  const reply = (await db.query(`select title from private.push_outbox order by id desc limit 1`)).rows[0];
  check('Push bei Antwort auf eigene Nachricht', reply?.title === 'Alice hat dir geantwortet', JSON.stringify(reply));

  await db.query(`update public.members set notify_chat_all = true where id = $1`, [alice.id]);
  await db.query(`insert into public.messages (author_id, body) values ($1, 'Allgemeine Runde')`, [bob.id]);
  const chatAll = (await db.query(`select m.display_name, o.title from private.push_outbox o join public.members m on m.id = o.member_id order by o.id desc limit 1`)).rows[0];
  check('Push bei jeder Chat-Nachricht nur, wenn eingestellt', chatAll?.display_name === 'Alice' && chatAll.title === 'Bob im Stammtisch-Chat');

  const [meeting] = (await db.query(`select id, version, starts_at from public.meetings where status = 'open'`)).rows;
  await db.query(
    `insert into public.meeting_changes (meeting_id, version, changed_by, reason, old_starts_at, new_starts_at, old_location, new_location)
     values ($1, $2 + 1, $3, 'Raum frei', $4, '2026-12-03 18:30:00+00', '', 'Hafen')`,
    [meeting.id, meeting.version, bob.id, meeting.starts_at],
  );
  await db.query(`update public.meetings set starts_at = '2026-12-03 18:30:00+00', location = 'Hafen', version = version + 1 where id = $1`, [meeting.id]);
  const meetingPush = (await db.query(`select m.display_name, o.title, o.body from private.push_outbox o join public.members m on m.id = o.member_id where o.tag = $1`, ['termin-' + meeting.id])).rows;
  check('Push bei Terminänderung an alle außer dem Ändernden', meetingPush.length === 1 && meetingPush[0].display_name === 'Alice'
    && meetingPush[0].body.startsWith('03.12.2026, 19:30 Uhr · Hafen'), JSON.stringify(meetingPush));

  const [card] = (await db.query(`select id from public.ideas where author_id = $1 and deleted_at is null limit 1`, [alice.id])).rows;
  await db.query(`insert into public.ideas (title, author_id, parent_id) values ('Weiter gedacht', $1, $2)`, [bob.id, card.id]);
  const followPush = (await db.query(`select title from private.push_outbox order by id desc limit 1`)).rows[0];
  check('Push bei Weiterentwicklung der eigenen Karte', followPush?.title === 'Bob hat deine Karte weiterentwickelt');

  await db.query('set role service_role');
  const batch = (await db.query('select public.push_claim_batch(10) as batch')).rows[0].batch;
  check('Versandliste enthält Empfängergeräte', batch.length > 0 && batch.every((entry) => entry.subscriptions.length === 1));
  await db.query(`select public.push_report($1, '[]'::jsonb, $2, '{}')`, [batch.map((entry) => entry.id), ['https://push.example.org/abc']]);
  await db.query('reset role');
  const open = Number((await db.query('select count(*) from private.push_outbox where sent_at is null')).rows[0].count);
  const disabled = (await db.query(`select disabled_at from private.push_subscriptions where endpoint = 'https://push.example.org/abc'`)).rows[0];
  check('Versand quittiert, abgelaufenes Gerät abgeschaltet (nicht gelöscht)', open === 0 && disabled?.disabled_at !== null);
}

async function documentChecks(db) {
  const [card] = (await db.query(`select id, title, version from public.ideas where kind = 'dokument' and deleted_at is null order by created_at limit 1`)).rows;
  check('Dokument-Karte aus der Rechteprüfung vorhanden', card !== undefined);
  if (!card) return;
  const attempt = async (sql) => {
    try {
      await db.query(sql, [card.id]);
      return null;
    } catch (error) {
      return error.message;
    }
  };
  const file = await attempt(`update public.ideas set attachment_id = null where id = $1`);
  check('Datei einer Karte auch als Eigentümer nicht änderbar', file === 'Datei und Vorschau einer Karte lassen sich nicht ändern.', file ?? '');
  const preview = await attempt(`update public.ideas set preview_text = 'anders' where id = $1`);
  check('Vorschau einer Karte auch als Eigentümer nicht änderbar', preview === 'Datei und Vorschau einer Karte lassen sich nicht ändern.', preview ?? '');
  const kind = await attempt(`update public.ideas set kind = 'text', attachment_id = null, preview_text = null, preview_image_data = null where id = $1`);
  check('Dokument-Karte nicht in Textkarte umwandelbar', kind === 'Datei und Vorschau einer Karte lassen sich nicht ändern.', kind ?? '');
  const body = await attempt(`update public.ideas set body = 'Inhalt' where id = $1`);
  check('Inhalt einer Dokument-Karte auch als Eigentümer nicht änderbar',
    body === 'Der Inhalt einer Dokument-Karte lässt sich nicht ändern. Titel und Schlagwörter schon.', body ?? '');
  const [textCard] = (await db.query(`select id from public.ideas where kind = 'text' limit 1`)).rows;
  let textToDoc = null;
  try {
    await db.query(`update public.ideas set preview_text = 'x' where id = $1`, [textCard.id]);
  } catch (error) {
    textToDoc = error.message;
  }
  check('Textkarte bekommt keine Vorschau nachträglich', textToDoc === 'Datei und Vorschau einer Karte lassen sich nicht ändern.', textToDoc ?? '');
  await db.query(`update public.ideas set title = title || ' (geprüft)', tags = array['doku'] where id = $1`, [card.id]);
  const [after] = (await db.query(`select title, tags from public.ideas where id = $1`, [card.id])).rows;
  check('Titel und Schlagwörter einer Dokument-Karte bleiben änderbar', after.title === `${card.title} (geprüft)` && after.tags.join() === 'doku');
  const broadcasts = Number((await db.query(`select count(*) from realtime.local_messages where payload ->> 't' = 'ideas' and payload ->> 'id' = $1`, [card.id])).rows[0].count);
  check('Dokument-Karten lösen Live-Benachrichtigung aus (nur Tabelle und Schlüssel)', broadcasts > 0);
  const document = (await db.query(`select count(*) from public.ideas where kind = 'dokument'`)).rows[0].count;
  const withFile = (await db.query(`select count(distinct attachment_id) from public.ideas where attachment_id is not null`)).rows[0].count;
  check('Je Datei höchstens eine Karte', document === withFile, `${document} Karten, ${withFile} Dateien`);
}

async function restoreChecks(db) {
  await db.query('set role service_role');
  const snapshot = (await db.query('select public.export_snapshot() as data')).rows[0].data;
  await db.query('reset role');
  const tables = Object.keys(snapshot.tables);
  const source = {};
  for (const table of tables) source[table] = Number((await db.query(`select count(*) from public.${table}`)).rows[0].count);

  const target = 'stammtisch_wiederherstellung';
  psql('postgres', ['-c', `drop database if exists ${target}`, '-c', `create database ${target}`]);
  psql(target, ['-c', "do $$ begin perform 1; end $$"]);
  const bootstrap = join(ROOT, 'scripts', 'lokal', 'bootstrap.sql');
  try {
    psql(target, ['-f', bootstrap]);
  } catch {
    psql(target, ['-c', 'create schema if not exists extensions; create schema if not exists realtime;']);
  }
  for (const file of readdirSync(join(ROOT, 'supabase', 'migrations')).sort()) {
    psql(target, ['-f', join(ROOT, 'supabase', 'migrations', file)]);
  }
  const restoreDb = new pg.Client({ connectionString: `${ADMIN}/${target}` });
  await restoreDb.connect();
  try {
    const restored = (await restoreDb.query('select private.restore_snapshot($1) as result', [snapshot])).rows[0].result;
    const mismatches = [];
    for (const table of tables) {
      const count = Number((await restoreDb.query(`select count(*) from public.${table}`)).rows[0].count);
      if (count !== source[table]) mismatches.push(`${table}: ${count} statt ${source[table]}`);
    }
    check('Wiederherstellung: alle Tabellen vollständig', mismatches.length === 0, mismatches.join(', '));
    check('Wiederherstellung: Anmeldungen bleiben gültig', restored.member_tokens > 0);
    const outbox = Number((await restoreDb.query('select count(*) from private.push_outbox')).rows[0].count);
    check('Wiederherstellung löst keine Benachrichtigungen aus', outbox === 0);
    const open = Number((await restoreDb.query(`select count(*) from public.meetings where status = 'open'`)).rows[0].count);
    check('Wiederherstellung: genau ein offener Termin', open === 1);
    const sourceDocs = snapshot.tables.ideas.filter((row) => row.kind === 'dokument');
    const restoredDocs = (await restoreDb.query(`select id, attachment_id, preview_text, preview_image_data from public.ideas where kind = 'dokument'`)).rows;
    check('Wiederherstellung: Dokument-Karten mit Datei und Vorschau', sourceDocs.length > 0 && sourceDocs.every((row) => restoredDocs.some((doc) =>
      doc.id === row.id && doc.attachment_id === row.attachment_id && doc.preview_text === row.preview_text && doc.preview_image_data === row.preview_image_data)),
    `${restoredDocs.length} von ${sourceDocs.length}`);
    const legacyId = randomUUID();
    const author = snapshot.tables.members[0].id;
    const legacy = {
      tables: {
        ideas: [{
          id: legacyId, title: 'Aus alter Sicherung', body: 'ohne Art', author_id: author, parent_id: null, tags: [], source_message_id: null,
          created_at: '2026-11-01T18:00:00Z', updated_at: '2026-11-01T18:00:00Z', version: 1, deleted_at: null, deleted_by: null,
        }],
      },
    };
    await restoreDb.query('select private.restore_snapshot($1) as result', [legacy]);
    const legacyRow = (await restoreDb.query('select kind, attachment_id from public.ideas where id = $1', [legacyId])).rows[0];
    check('Wiederherstellung älterer Sicherungen ohne Spalte kind (wird Textkarte)', legacyRow?.kind === 'text' && legacyRow.attachment_id === null, JSON.stringify(legacyRow));
    const again = (await restoreDb.query('select private.restore_snapshot($1) as result', [snapshot])).rows[0].result;
    check('Wiederherstellung ist wiederholbar (fügt nichts doppelt ein)', Object.values(again).every((value) => value === 0), JSON.stringify(again));
  } finally {
    await restoreDb.end();
  }
}

async function main() {
  const db = new pg.Client({ connectionString: `${ADMIN}/stammtisch` });
  await db.connect();
  try {
    await pushChecks(db);
    await documentChecks(db);
    await restoreChecks(db);
  } finally {
    await db.end();
  }
  const failed = results.filter((entry) => !entry.ok);
  for (const entry of results) process.stdout.write(`${entry.ok ? 'BESTANDEN' : 'FEHLER   '}  ${entry.name}${!entry.ok && entry.detail ? `  (${entry.detail})` : ''}\n`);
  process.stdout.write(`\n${results.length - failed.length} von ${results.length} Prüfungen bestanden.\n`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

main().catch((error) => {
  process.stderr.write(`Abbruch: ${error.stack ?? error.message}\n`);
  process.exitCode = 2;
});
