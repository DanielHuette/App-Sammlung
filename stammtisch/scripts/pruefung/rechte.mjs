import { randomUUID } from 'node:crypto';

const BASE = (process.env.PRUEF_URL ?? 'http://127.0.0.1:54321') + '/rest/v1';
const KEY = process.env.PRUEF_KEY ?? 'lokal';
const INVITE = process.env.PRUEF_EINLADUNG ?? 'MUENSTER26';
const MODERATOR = process.env.PRUEF_MODERATOR ?? 'MODERATOR-LOKAL-1';
const BACKUP = process.env.PRUEF_SICHERUNG ?? 'lokal-sicherung-0123456789abcdef0123456789';
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const results = [];

async function call(token, path, { body, method = body ? 'POST' : 'GET', ip } = {}) {
  const headers = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };
  if (token) headers['x-stammtisch-token'] = token;
  if (ip) headers['x-forwarded-for'] = ip;
  const response = await fetch(`${BASE}/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const rpc = (token, fn, args = {}, ip) => call(token, `rpc/${fn}`, { body: args, ip });

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
}

async function join(name, moderatorCode) {
  const res = await rpc(null, 'join_stammtisch', { p_invite_code: INVITE, p_display_name: name, p_moderator_code: moderatorCode ?? null }, `10.0.0.${Math.floor(Math.random() * 200) + 20}`);
  if (!res.data?.ok) throw new Error(`Beitritt ${name} fehlgeschlagen: ${JSON.stringify(res.data)}`);
  return res.data.token;
}

async function main() {
  const anonIdeas = await call(null, 'ideas?select=*');
  check('Ohne Token: keine Karten lesbar', anonIdeas.status === 200 && anonIdeas.data.length === 0);
  const anonCreate = await rpc(null, 'create_idea', { p_id: randomUUID(), p_title: 'x', p_body: '' });
  check('Ohne Token: keine Karte anlegbar', anonCreate.status >= 400, anonCreate.data?.message);
  const wrongToken = await call('0'.repeat(64), 'members?select=*');
  check('Falsches Token: keine Teilnehmer lesbar', wrongToken.data.length === 0);

  const wrong = await rpc(null, 'join_stammtisch', { p_invite_code: 'FALSCH', p_display_name: 'Eve' }, '10.9.9.9');
  check('Falscher Einladungscode wird abgelehnt', wrong.data?.ok === false && wrong.data?.reason === 'invite_code');
  for (let i = 0; i < 8; i += 1) await rpc(null, 'join_stammtisch', { p_invite_code: 'FALSCH', p_display_name: 'Eve' }, '10.9.9.9');
  const limited = await rpc(null, 'join_stammtisch', { p_invite_code: INVITE, p_display_name: 'Eve' }, '10.9.9.9');
  check('Nach 8 Fehlversuchen gesperrt, auch mit richtigem Code', limited.data?.reason === 'rate_limited');
  const wrongMod = await rpc(null, 'join_stammtisch', { p_invite_code: INVITE, p_display_name: 'Mallory', p_moderator_code: 'RATEN-RATEN' }, '10.8.8.8');
  check('Falscher Moderator-Code wird abgelehnt', wrongMod.data?.reason === 'moderator_code');

  const alice = await join('Alice');
  const bob = await join('Bob');
  const mod = await join('Daniel', MODERATOR);
  const aliceInfo = await rpc(alice, 'session_info');
  check('Sitzung liefert eigene Rolle', aliceInfo.data?.role === 'member' && aliceInfo.data?.display_name === 'Alice');
  const modInfo = await rpc(mod, 'session_info');
  check('Moderator-Code vergibt Moderatorrolle', modInfo.data?.role === 'moderator');
  const tokenTable = await call(alice, 'member_tokens?select=*');
  check('Token-Tabelle nicht über die Schnittstelle erreichbar', tokenTable.status === 404);
  const selfPromote = await rpc(alice, 'set_project_title', { p_title: 'Gekapert' });
  check('Teilnehmer kann Projekttitel nicht ändern', selfPromote.status >= 400);

  const ideaId = randomUUID();
  const created = await rpc(alice, 'create_idea', { p_id: ideaId, p_title: 'Radweg am Kanal', p_body: 'Licht fehlt', p_x: 10, p_y: 20 });
  check('Karte anlegen', created.data?.status === 'ok' && created.data.row.author_id === aliceInfo.data.id);
  const again = await rpc(alice, 'create_idea', { p_id: ideaId, p_title: 'Doppelt', p_body: '' });
  check('Doppelt gesendete Karte bleibt einmalig (Offline-Wiederholung)', again.data?.row?.title === 'Radweg am Kanal');
  const bobEdit = await rpc(bob, 'update_idea', { p_id: ideaId, p_title: 'Übernommen', p_body: '', p_expected_version: 1 });
  check('Fremde Karte nicht bearbeitbar', bobEdit.status >= 400, bobEdit.data?.message);
  const modEdit = await rpc(mod, 'update_idea', { p_id: ideaId, p_title: 'Moderiert', p_body: '', p_expected_version: 1 });
  check('Auch Moderator bearbeitet fremde Karten nicht', modEdit.status >= 400);
  const edit = await rpc(alice, 'update_idea', { p_id: ideaId, p_title: 'Radweg am Kanal, beleuchtet', p_body: 'Licht fehlt', p_expected_version: 1 });
  check('Eigene Karte bearbeiten erhöht Version', edit.data?.row?.version === 2);
  const stale = await rpc(alice, 'update_idea', { p_id: ideaId, p_title: 'Alt', p_body: '', p_expected_version: 1 });
  check('Veraltete Fassung ergibt Konflikt statt Überschreiben', stale.data?.status === 'conflict' && stale.data.row.version === 2);
  const versions = await call(bob, `idea_versions?select=*&idea_id=eq.${ideaId}`);
  check('Versionshistorie bewahrt alte Fassung', versions.data.length === 1 && versions.data[0].title === 'Radweg am Kanal');

  const otherId = randomUUID();
  await rpc(bob, 'create_idea', { p_id: otherId, p_title: 'Bürgerhaushalt', p_body: '' });
  const linkId = randomUUID();
  const link = await rpc(bob, 'create_link', { p_id: linkId, p_source_id: otherId, p_target_id: ideaId, p_label: 'finanziert' });
  check('Karten verknüpfen (mit Beschriftung)', link.data?.row?.label === 'finanziert');
  const selfLink = await rpc(bob, 'create_link', { p_id: randomUUID(), p_source_id: otherId, p_target_id: otherId });
  check('Karte nicht mit sich selbst verknüpfbar', selfLink.status >= 400);

  const bobDelete = await rpc(bob, 'delete_item', { p_kind: 'idea', p_id: ideaId });
  check('Fremde Karte nicht löschbar', bobDelete.status >= 400);
  const modDelete = await rpc(mod, 'delete_item', { p_kind: 'idea', p_id: ideaId });
  check('Moderator legt Karte in den Papierkorb', modDelete.data?.row?.deleted_at);
  const bobSees = await call(bob, `ideas?select=id&id=eq.${ideaId}`);
  check('Gelöschte Karte für andere unsichtbar', bobSees.data.length === 0);
  const aliceSees = await call(alice, `ideas?select=id,deleted_at&id=eq.${ideaId}`);
  check('Ersteller sieht eigene gelöschte Karte (nichts geht verloren)', aliceSees.data.length === 1);
  const aliceRestore = await rpc(alice, 'restore_item', { p_kind: 'idea', p_id: ideaId });
  check('Nur Moderator stellt wieder her', aliceRestore.status >= 400);
  const modRestore = await rpc(mod, 'restore_item', { p_kind: 'idea', p_id: ideaId });
  check('Moderator stellt aus dem Papierkorb wieder her', modRestore.data?.row?.deleted_at === null);

  const commentId = randomUUID();
  await rpc(bob, 'add_comment', { p_id: commentId, p_idea_id: ideaId, p_contribution_id: null, p_body: 'Gute Idee' });
  const aliceDelComment = await rpc(alice, 'delete_item', { p_kind: 'comment', p_id: commentId });
  check('Fremden Kommentar nicht löschbar', aliceDelComment.status >= 400);
  const thumb = await rpc(bob, 'set_reaction', { p_idea_id: ideaId, p_contribution_id: null, p_active: true });
  const unthumb = await rpc(bob, 'set_reaction', { p_idea_id: ideaId, p_contribution_id: null, p_active: false });
  check('Daumen setzen und zurücknehmen (Zeile bleibt)', thumb.data?.row?.active === true && unthumb.data?.row?.id === thumb.data.row.id);

  const meetingId = await rpc(alice, 'ensure_meeting');
  const meeting = (await call(alice, `meetings?select=*&id=eq.${meetingId.data}`)).data[0];
  const noReason = await rpc(bob, 'change_meeting', { p_meeting_id: meeting.id, p_starts_at: '2026-11-12T18:30:00Z', p_location: 'Hafenkäserei', p_reason: '', p_expected_version: meeting.version });
  check('Terminänderung ohne Begründung abgelehnt', noReason.status >= 400, noReason.data?.message);
  const changed = await rpc(bob, 'change_meeting', { p_meeting_id: meeting.id, p_starts_at: '2026-11-12T18:30:00Z', p_location: 'Hafenkäserei', p_reason: 'Raum frei', p_expected_version: meeting.version });
  check('Terminänderung mit Begründung', changed.data?.status === 'ok' && changed.data.row.location === 'Hafenkäserei');
  const staleMeeting = await rpc(alice, 'change_meeting', { p_meeting_id: meeting.id, p_starts_at: '2026-11-13T18:30:00Z', p_location: 'x', p_reason: 'später', p_expected_version: meeting.version });
  check('Gleichzeitige Terminänderung ergibt Konflikt', staleMeeting.data?.status === 'conflict');
  const log = await call(alice, `meeting_changes?select=*&meeting_id=eq.${meeting.id}`);
  check('Änderungsprotokoll sichtbar mit Begründung', log.data.length === 1 && log.data[0].reason === 'Raum frei');

  const openC = randomUUID(), doneC = randomUUID();
  await rpc(alice, 'add_contribution', { p_id: openC, p_meeting_id: meeting.id, p_kind: 'anliegen', p_title: 'Beamer besorgen', p_body: '', p_idea_id: ideaId });
  await rpc(bob, 'add_contribution', { p_id: doneC, p_meeting_id: meeting.id, p_kind: 'vorschlag', p_title: 'Getränke', p_body: '' });
  await rpc(alice, 'set_reaction', { p_idea_id: null, p_contribution_id: openC, p_active: true });
  const bobStatus = await rpc(bob, 'set_contribution_status', { p_id: openC, p_status: 'erledigt' });
  check('Fremden Beitrag nicht abhaken', bobStatus.status >= 400);
  await rpc(bob, 'set_contribution_status', { p_id: doneC, p_status: 'erledigt' });
  const bobArchive = await rpc(bob, 'archive_meeting', { p_meeting_id: meeting.id });
  check('Nur Moderator archiviert vorzeitig', bobArchive.status >= 400);
  const archived = await rpc(mod, 'archive_meeting', { p_meeting_id: meeting.id });
  check('Archivieren überträgt offene Beiträge', archived.data?.carried === 1);
  const next = (await call(alice, `contributions?select=*&meeting_id=eq.${archived.data.next}`)).data;
  check('Übertragener Beitrag verweist auf Original', next.length === 1 && next[0].carried_from_id === openC && next[0].title === 'Beamer besorgen');
  const original = (await call(alice, `contributions?select=status&id=eq.${openC}`)).data[0];
  check('Original im Archiv als übertragen markiert', original?.status === 'uebertragen');
  const carriedThumbs = (await call(alice, `reactions?select=*&contribution_id=eq.${next[0]?.id}`)).data;
  check('Daumen werden mitübertragen', carriedThumbs.length === 1);
  const editArchived = await rpc(alice, 'set_contribution_status', { p_id: openC, p_status: 'offen' });
  check('Archivierte Beiträge bleiben unverändert', editArchived.status >= 400);
  const addToArchived = await rpc(alice, 'add_contribution', { p_id: randomUUID(), p_meeting_id: meeting.id, p_kind: 'idee', p_title: 'zu spät', p_body: '' });
  check('Kein Beitrag in archivierten Termin', addToArchived.status >= 400);

  const candidates = (await call(alice, 'logo_candidates?select=id')).data.map((row) => row.id);
  const modAdd1 = await rpc(mod, 'add_logo_candidate', { p_id: randomUUID(), p_name: 'Fahrrad', p_image_data: PIXEL, p_accent_color: '#9a6a2c' });
  const bobAdd = await rpc(bob, 'add_logo_candidate', { p_id: randomUUID(), p_name: 'Fremd', p_image_data: PIXEL, p_accent_color: '#9a6a2c' });
  check('Nur Moderator pflegt Logo-Kandidaten', modAdd1.data?.id && bobAdd.status >= 400);
  const tooEarly = await rpc(alice, 'cast_logo_votes', { p_candidate_ids: [candidates[0], modAdd1.data.id] });
  check('Abstimmung erst ab 3 Kandidaten', tooEarly.status >= 400, tooEarly.data?.message);
  const modAdd2 = await rpc(mod, 'add_logo_candidate', { p_id: randomUUID(), p_name: 'Prinzipalmarkt', p_image_data: PIXEL, p_accent_color: '#7a4f2a' });
  const ids = [candidates[0], modAdd1.data.id, modAdd2.data.id];
  const twoOnly = await rpc(alice, 'cast_logo_votes', { p_candidate_ids: ids.slice(0, 2) });
  check('Genau 3 Stimmen nötig', twoOnly.status >= 400);
  const aliceVote = await rpc(alice, 'cast_logo_votes', { p_candidate_ids: ids });
  check('Abstimmen mit 3 Kandidaten', aliceVote.status === 200);
  const twice = await rpc(alice, 'cast_logo_votes', { p_candidate_ids: ids });
  check('Nur einmal abstimmen', twice.status >= 400);
  const hidden = await rpc(alice, 'logo_results');
  check('Ergebnisse vor Freigabe verborgen', hidden.status >= 400);
  const peek = await call(bob, 'logo_votes?select=*');
  check('Fremde Stimmen nicht lesbar', peek.data.length === 0);
  await rpc(bob, 'cast_logo_votes', { p_candidate_ids: ids });
  const modView = await rpc(mod, 'logo_results');
  check('Moderator sieht Zwischenstand', modView.data?.voters === 2);
  const tie = await rpc(mod, 'release_logo_results', {});
  check('Gleichstand wird gemeldet', tie.data?.status === 'tie' && tie.data.candidates.length === 3);
  const bobRelease = await rpc(bob, 'release_logo_results', { p_winner_id: ids[1] });
  check('Nur Moderator gibt frei', bobRelease.status >= 400);
  const released = await rpc(mod, 'release_logo_results', { p_winner_id: ids[1] });
  check('Moderator entscheidet Gleichstand und gibt frei', released.data?.status === 'ok' && released.data.winner === ids[1]);
  const visible = await rpc(alice, 'logo_results');
  check('Ergebnisse nach Freigabe sichtbar', visible.data?.tally?.length === 3);
  const late = await join('Spätkommer');
  const lateVote = await rpc(late, 'cast_logo_votes', { p_candidate_ids: ids });
  check('Nach Freigabe keine Stimmabgabe mehr', lateVote.status >= 400);
  const deleteWinner = await rpc(mod, 'delete_item', { p_kind: 'logo', p_id: ids[1] });
  check('Gewähltes Logo nicht löschbar', deleteWinner.status >= 400);

  const badBackup = await rpc(null, 'daily_maintenance', { p_backup_token: 'falsch' });
  check('Sicherung ohne gültiges Token verweigert', badBackup.data?.ok === false);
  const backup = await rpc(null, 'daily_maintenance', { p_backup_token: BACKUP });
  const tables = Object.keys(backup.data?.tables ?? {});
  check('Sicherung enthält alle Tabellen, aber keine Tokens', backup.data?.ok && tables.length === 19 && !JSON.stringify(backup.data).includes('token_hash'));

  const followId = randomUUID();
  const follow = await rpc(alice, 'create_idea', {
    p_id: followId, p_title: 'Bürgerhaushalt für Licht', p_body: '', p_parent_id: otherId, p_tags: ['#KI', 'ki', ' Radweg ', ''],
  });
  check('Folgekarte merkt sich die Ausgangskarte', follow.data?.row?.parent_id === otherId);
  check('Schlagwörter vereinheitlicht (klein, ohne #, ohne Doppelte)', JSON.stringify(follow.data?.row?.tags) === '["ki","radweg"]');
  const autoLink = await call(bob, `idea_links?select=*&source_id=eq.${followId}&target_id=eq.${otherId}`);
  check('Folgekarte automatisch mit „baut auf“ verknüpft', autoLink.data.length === 1 && autoLink.data[0].label === 'baut auf');
  const tooMany = await rpc(alice, 'create_idea', { p_id: randomUUID(), p_title: 'x', p_body: '', p_tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] });
  check('Höchstens 6 Schlagwörter (Rest abgeschnitten)', tooMany.data?.row?.tags?.length === 6);
  const tagEdit = await rpc(bob, 'update_idea', { p_id: followId, p_title: 'x', p_body: '', p_expected_version: 1, p_tags: ['fremd'] });
  check('Fremde Schlagwörter nicht änderbar', tagEdit.status >= 400);

  const pinByMember = await rpc(alice, 'set_pinned_idea', { p_idea_id: followId });
  check('Nur Moderator heftet Frage der Woche an', pinByMember.status >= 400);
  const pin = await rpc(mod, 'set_pinned_idea', { p_idea_id: followId });
  check('Moderator heftet Frage der Woche an', pin.data?.pinned_idea_id === followId);

  const firstVisit = await rpc(bob, 'mark_visit');
  const secondVisit = await rpc(bob, 'mark_visit');
  check('Letzter Besuch wird serverseitig gemerkt', firstVisit.data === null && typeof secondVisit.data === 'string');

  const bobInfo = await rpc(bob, 'session_info');
  const msgId = randomUUID();
  const sent = await rpc(alice, 'send_message', {
    p_id: msgId, p_idea_id: null, p_contribution_id: null, p_body: 'Hallo @Bob, schau mal', p_mentions: [bobInfo.data.id, randomUUID()],
  });
  check('Nachricht im Gruppenchat senden', sent.data?.row?.body === 'Hallo @Bob, schau mal');
  check('Erwähnungen nur gültiger Teilnehmer bleiben', JSON.stringify(sent.data?.row?.mentions) === JSON.stringify([bobInfo.data.id]));
  const resent = await rpc(alice, 'send_message', { p_id: msgId, p_idea_id: null, p_contribution_id: null, p_body: 'doppelt' });
  check('Doppelt gesendete Nachricht bleibt einmalig', resent.data?.row?.body === 'Hallo @Bob, schau mal');
  const empty = await rpc(alice, 'send_message', { p_id: randomUUID(), p_idea_id: null, p_contribution_id: null, p_body: '   ' });
  check('Leere Nachricht abgelehnt', empty.status >= 400);
  const thread = await rpc(bob, 'send_message', { p_id: randomUUID(), p_idea_id: followId, p_contribution_id: null, p_body: 'Gute Idee', p_reply_to_id: msgId });
  check('Antwort im Faden einer Karte', thread.data?.row?.idea_id === followId && thread.data.row.reply_to_id === msgId);
  const foreignEdit = await rpc(bob, 'edit_message', { p_id: msgId, p_body: 'gekapert', p_mentions: [], p_expected_version: 1 });
  check('Fremde Nachricht nicht bearbeitbar', foreignEdit.status >= 400);
  const ownEdit = await rpc(alice, 'edit_message', { p_id: msgId, p_body: 'Hallo @Bob, schau dir das an', p_mentions: [bobInfo.data.id], p_expected_version: 1 });
  check('Eigene Nachricht bearbeiten (Version 2, Zeitstempel)', ownEdit.data?.row?.version === 2 && ownEdit.data.row.edited_at !== null);
  const msgVersions = await call(bob, `message_versions?select=*&message_id=eq.${msgId}`);
  check('Bearbeitungshistorie bewahrt alten Text', msgVersions.data.length === 1 && msgVersions.data[0].body === 'Hallo @Bob, schau mal');
  const staleEdit = await rpc(alice, 'edit_message', { p_id: msgId, p_body: 'alt', p_mentions: [], p_expected_version: 1 });
  check('Veraltete Bearbeitung ergibt Konflikt', staleEdit.data?.status === 'conflict');
  const reaction = await rpc(bob, 'set_message_reaction', { p_message_id: msgId, p_emoji: '🍻', p_active: true });
  check('Reaktion auf Nachricht', reaction.data?.row?.emoji === '🍻');
  const badEmoji = await rpc(bob, 'set_message_reaction', { p_message_id: msgId, p_emoji: '💩', p_active: true });
  check('Nur Emojis aus der kleinen Auswahl', badEmoji.status >= 400);
  const bobDeletesMsg = await rpc(bob, 'delete_item', { p_kind: 'message', p_id: msgId });
  check('Fremde Nachricht nicht löschbar', bobDeletesMsg.status >= 400);
  await rpc(mod, 'delete_item', { p_kind: 'message', p_id: msgId });
  const hiddenMsg = await call(bob, `messages?select=id&id=eq.${msgId}`);
  const authorMsg = await call(alice, `messages?select=id,deleted_at&id=eq.${msgId}`);
  check('Gelöschte Nachricht bleibt erhalten (weich gelöscht)', hiddenMsg.data.length === 0 && authorMsg.data[0]?.deleted_at !== null);
  const readMark = await rpc(bob, 'mark_chat_read');
  check('Gelesen-Marke für Ungelesen-Zähler', readMark.data?.row?.chat_read_at !== null);
  const fromChat = await rpc(bob, 'create_idea', { p_id: randomUUID(), p_title: 'Aus dem Chat', p_body: 'Gute Idee', p_source_message_id: thread.data.row.id });
  check('„Daraus eine Karte machen“ verweist auf die Nachricht', fromChat.data?.row?.source_message_id === thread.data.row.id);

  const meetingNow = (await call(alice, 'meetings?select=id&status=eq.open')).data[0].id;
  const slotA = randomUUID();
  const slotB = randomUUID();
  await rpc(alice, 'add_slot', { p_id: slotA, p_meeting_id: meetingNow, p_title: 'Agenten in 5 Minuten', p_duration_minutes: 5 });
  const slot = await rpc(bob, 'add_slot', { p_id: slotB, p_meeting_id: meetingNow, p_title: 'Lokale Modelle', p_duration_minutes: 10 });
  check('Slot anbieten (Titel, Dauer)', slot.data?.row?.duration_minutes === 10);
  const slotThumb = await rpc(alice, 'set_reaction', { p_idea_id: null, p_contribution_id: null, p_slot_id: slotB, p_active: true });
  check('Daumen für Slot', slotThumb.data?.row?.slot_id === slotB);
  const orderByMember = await rpc(alice, 'set_slot_order', { p_meeting_id: meetingNow, p_ids: [slotB, slotA] });
  check('Nur Moderator legt Reihenfolge fest', orderByMember.status >= 400);
  await rpc(mod, 'set_slot_order', { p_meeting_id: meetingNow, p_ids: [slotB, slotA] });
  const ordered = await call(bob, `talk_slots?select=id,position&meeting_id=eq.${meetingNow}&order=position.asc`);
  check('Moderator legt Reihenfolge fest', ordered.data[0]?.id === slotB && ordered.data[0].position === 1 && ordered.data[1]?.position === 2);

  const attachmentId = randomUUID();
  const registered = await rpc(alice, 'register_attachment', { p_id: attachmentId, p_kind: 'audio', p_mime_type: 'audio/webm', p_size_bytes: 12000, p_file_name: 'Sprach Nachricht.webm' });
  check('Anhang anmelden (sicherer Speicherpfad)', registered.data?.row?.storage_path === `${attachmentId}/sprach-nachricht.webm`);
  const tooBig = await rpc(alice, 'register_attachment', { p_id: randomUUID(), p_kind: 'pdf', p_mime_type: 'application/pdf', p_size_bytes: 10485761, p_file_name: 'gross.pdf' });
  check('Anhänge über 10 MB abgelehnt', tooBig.status >= 400);
  const access = await rpc(bob, 'attachment_access', { p_id: attachmentId });
  check('Teilnehmer erhalten Zugriff auf Anhänge', access.data?.path === `${attachmentId}/sprach-nachricht.webm` && access.data.mine === false);
  const anonAccess = await rpc(null, 'attachment_access', { p_id: attachmentId });
  check('Ohne Token kein Zugriff auf Anhänge', anonAccess.status >= 400);
  const stolen = await rpc(bob, 'send_message', { p_id: randomUUID(), p_idea_id: null, p_contribution_id: null, p_body: '', p_attachment_id: attachmentId });
  check('Fremden Anhang nicht verschickbar', stolen.status >= 400);
  const voice = await rpc(alice, 'send_message', { p_id: randomUUID(), p_idea_id: null, p_contribution_id: null, p_body: '', p_attachment_id: attachmentId });
  check('Sprachnachricht ohne Text verschickbar', voice.data?.row?.attachment_id === attachmentId);

  const NUR_EIGENE = 'Nur eigene, fertig hochgeladene Dateien werden zur Karte.';
  const SCHON_KARTE = 'Zu dieser Datei gibt es schon eine Karte.';
  const textFile = randomUUID();
  const textFileReg = await rpc(alice, 'register_attachment', { p_id: textFile, p_kind: 'text', p_mime_type: 'text/markdown', p_size_bytes: 42, p_file_name: 'Notizen.md' });
  check('Textdatei als Anhang anmelden (text/markdown)', textFileReg.data?.row?.kind === 'text', textFileReg.data?.message);
  const plainReg = await rpc(alice, 'register_attachment', { p_id: randomUUID(), p_kind: 'text', p_mime_type: 'text/plain', p_size_bytes: 10, p_file_name: 'liste.txt' });
  check('Textdatei als Anhang anmelden (text/plain)', plainReg.data?.row?.mime_type === 'text/plain', plainReg.data?.message);
  const fakeText = await rpc(alice, 'register_attachment', { p_id: randomUUID(), p_kind: 'text', p_mime_type: 'image/png', p_size_bytes: 10, p_file_name: 'bild.png' });
  check('Art text nur mit Text-MIME-Typ', fakeText.status >= 400);
  const docId = randomUUID();
  const docArgs = {
    p_id: docId, p_title: ' Notizen ', p_attachment_id: textFile, p_preview_text: '# Notizen\nLicht am Kanal',
    p_preview_image_data: null, p_x: 40, p_y: 60, p_tags: ['#Doku'],
  };
  const anonDoc = await rpc(null, 'create_document_idea', { ...docArgs, p_id: randomUUID() });
  check('Ohne Token keine Dokument-Karte', anonDoc.status >= 400);
  const notUploaded = await rpc(alice, 'create_document_idea', docArgs);
  check('Dokument-Karte nur aus fertig hochgeladener Datei', notUploaded.status >= 400 && notUploaded.data?.message === NUR_EIGENE, notUploaded.data?.message);
  await rpc(alice, 'confirm_attachment', { p_id: textFile });
  const foreignDoc = await rpc(bob, 'create_document_idea', { ...docArgs, p_id: randomUUID() });
  check('Fremde Datei wird nicht zur Karte', foreignDoc.status >= 400 && foreignDoc.data?.message === NUR_EIGENE, foreignDoc.data?.message);
  const doc = await rpc(alice, 'create_document_idea', docArgs);
  const docRow = doc.data?.row;
  check('Dokument-Karte anlegen', doc.data?.status === 'ok' && docRow?.kind === 'dokument' && docRow.attachment_id === textFile
    && docRow.title === 'Notizen' && docRow.body === '' && docRow.preview_text === '# Notizen\nLicht am Kanal'
    && JSON.stringify(docRow.tags) === '["doku"]' && docRow.author_id === aliceInfo.data.id, JSON.stringify(doc.data));
  check('Antwort enthält kein Vorschaubild (wird gezielt nachgeladen)', docRow !== undefined && !('preview_image_data' in docRow));
  const docPos = await call(bob, `idea_positions?select=x,y&idea_id=eq.${docId}`);
  check('Dokument-Karte liegt an der gewünschten Stelle', docPos.data[0]?.x === 40 && docPos.data[0]?.y === 60, JSON.stringify(docPos.data));
  const docAgain = await rpc(alice, 'create_document_idea', { ...docArgs, p_title: 'Doppelt' });
  check('Doppelt gesendete Dokument-Karte bleibt einmalig', docAgain.data?.row?.title === 'Notizen', JSON.stringify(docAgain.data));
  const docTwice = await rpc(alice, 'create_document_idea', { ...docArgs, p_id: randomUUID() });
  check('Je Datei nur eine Karte', docTwice.status >= 400 && docTwice.data?.message === SCHON_KARTE, docTwice.data?.message);
  const docBody = await rpc(alice, 'update_idea', { p_id: docId, p_title: 'Notizen', p_body: 'Neuer Inhalt', p_expected_version: 1 });
  check('Inhalt einer Dokument-Karte nicht änderbar', docBody.status >= 400
    && docBody.data?.message === 'Der Inhalt einer Dokument-Karte lässt sich nicht ändern. Titel und Schlagwörter schon.', docBody.data?.message);
  const docEdit = await rpc(alice, 'update_idea', { p_id: docId, p_title: 'Notizen vom Stammtisch', p_body: '', p_expected_version: 1, p_tags: ['doku', 'Licht'] });
  check('Titel und Schlagwörter einer Dokument-Karte änderbar', docEdit.data?.status === 'ok' && docEdit.data.row.version === 2
    && docEdit.data.row.title === 'Notizen vom Stammtisch' && JSON.stringify(docEdit.data.row.tags) === '["doku","licht"]'
    && docEdit.data.row.attachment_id === textFile && docEdit.data.row.preview_text === '# Notizen\nLicht am Kanal', JSON.stringify(docEdit.data));
  const bobDocEdit = await rpc(bob, 'update_idea', { p_id: docId, p_title: 'Gekapert', p_body: '', p_expected_version: 2 });
  check('Fremde Dokument-Karte nicht bearbeitbar', bobDocEdit.status >= 400);
  const textCardList = await call(bob, `ideas?select=id,kind,attachment_id,preview_text&id=in.(${docId},${otherId})`);
  check('Karten tragen Art und Datei (Textkarte: text, ohne Datei)', textCardList.data.length === 2
    && textCardList.data.some((row) => row.id === otherId && row.kind === 'text' && row.attachment_id === null && row.preview_text === null));

  const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  const imageFile = randomUUID();
  await rpc(alice, 'register_attachment', { p_id: imageFile, p_kind: 'pdf', p_mime_type: 'application/pdf', p_size_bytes: 2048, p_file_name: 'Plan.pdf' });
  await rpc(alice, 'confirm_attachment', { p_id: imageFile });
  const badPreview = await rpc(alice, 'create_document_idea', {
    p_id: randomUUID(), p_title: 'Plan', p_attachment_id: imageFile, p_preview_text: null,
    p_preview_image_data: 'data:text/html;base64,PHNjcmlwdD4=', p_x: 0, p_y: 0, p_tags: [],
  });
  check('Vorschaubild nur als WebP oder JPEG', badPreview.status >= 400);
  const imageDocId = randomUUID();
  const imageDoc = await rpc(alice, 'create_document_idea', {
    p_id: imageDocId, p_title: 'Plan', p_attachment_id: imageFile, p_preview_text: null,
    p_preview_image_data: WEBP, p_x: 80, p_y: 90, p_tags: [],
  });
  check('PDF-Karte mit Vorschaubild anlegen', imageDoc.data?.row?.kind === 'dokument' && imageDoc.data.row.preview_text === null, JSON.stringify(imageDoc.data));
  const previewRead = await call(bob, `ideas?select=id,preview_image_data&id=in.(${imageDocId})`);
  check('Vorschaubild für alle Teilnehmer gezielt ladbar', previewRead.data[0]?.preview_image_data === WEBP);
  const previewAnon = await call(null, `ideas?select=id,preview_image_data&id=eq.${imageDocId}`);
  check('Ohne Token kein Vorschaubild', previewAnon.data.length === 0);
  const imageDocDelete = await rpc(mod, 'delete_item', { p_kind: 'idea', p_id: imageDocId });
  const imageDocRestore = await rpc(mod, 'restore_item', { p_kind: 'idea', p_id: imageDocId });
  check('Papierkorb für Dokument-Karten (ohne Vorschaubild in der Antwort)', imageDocDelete.data?.row?.deleted_at && imageDocRestore.data?.row?.deleted_at === null
    && !('preview_image_data' in imageDocDelete.data.row) && !('preview_image_data' in imageDocRestore.data.row));

  await rpc(alice, 'confirm_attachment', { p_id: attachmentId });
  const audioDoc = await rpc(alice, 'create_document_idea', { ...docArgs, p_id: randomUUID(), p_attachment_id: attachmentId });
  check('Sprachnachrichten werden nicht zur Karte', audioDoc.status >= 400 && audioDoc.data?.message === NUR_EIGENE, audioDoc.data?.message);
  const plainTextCard = await rpc(alice, 'create_idea', { p_id: randomUUID(), p_title: 'Normale Karte', p_body: 'Text' });
  check('Normale Karte bleibt Art text', plainTextCard.data?.row?.kind === 'text' && plainTextCard.data.row.attachment_id === null);

  for (const fn of ['export_snapshot', 'push_claim_batch', 'push_report', 'store_link_preview']) {
    const res = await rpc(alice, fn, {});
    check(`Dienstfunktion ${fn} für Teilnehmer gesperrt`, res.status >= 400);
  }
  const pushSave = await rpc(bob, 'save_push_subscription', { p_endpoint: 'https://push.example.org/abc', p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22) });
  const pushInfo = await rpc(bob, 'push_status');
  check('Push-Abonnement speichern', pushSave.status < 300 && pushInfo.data?.devices === 1);
  const subs = await call(bob, 'push_subscriptions?select=*');
  check('Push-Abonnements nicht über die Schnittstelle lesbar', subs.status === 404);

  await rpc(bob, 'sign_out');
  const afterSignOut = await rpc(bob, 'session_info');
  check('Abmelden macht das Token ungültig', afterSignOut.data === null);

  const failed = results.filter((r) => !r.ok);
  for (const r of results) process.stdout.write(`${r.ok ? 'BESTANDEN' : 'FEHLER   '}  ${r.name}${!r.ok && r.detail ? `  (${r.detail})` : ''}\n`);
  process.stdout.write(`\n${results.length - failed.length} von ${results.length} Prüfungen bestanden.\n`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

main().catch((error) => {
  process.stderr.write(`Abbruch: ${error.message}\n`);
  process.exitCode = 2;
});
