-- Messenger, Slots, Anhänge, Frage der Woche, „Neu seit dem letzten Besuch“, Push-Warteschlange,
-- Dienstfunktionen für die Edge Functions und Wiederherstellung aus einer Sicherung.
-- Schreibende Schnittstellen-Funktionen laufen wie bisher als security invoker; Zugriffsregeln und
-- Auslöser greifen. Was fremde Zeilen anfasst (Push-Empfänger, Sicherung), läuft in private.

-- ---------------------------------------------------------------------------
-- Nachrichten: Schutzregeln, Historie
-- ---------------------------------------------------------------------------
create or replace function private.guard_messages_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.idea_id is not null
     and not exists (select 1 from public.ideas i where i.id = new.idea_id and i.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Die Karte ist nicht mehr vorhanden.';
  end if;
  if new.contribution_id is not null
     and not exists (select 1 from public.contributions c where c.id = new.contribution_id and c.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Der Beitrag ist nicht mehr vorhanden.';
  end if;
  if new.reply_to_id is not null and not exists (select 1 from public.messages m where m.id = new.reply_to_id) then
    raise exception using errcode = 'P0001', message = 'Die Nachricht, auf die du antwortest, gibt es nicht.';
  end if;
  if new.attachment_id is not null and not exists (
    select 1 from public.attachments a where a.id = new.attachment_id and a.author_id = new.author_id
  ) then
    raise exception using errcode = '42501', message = 'Nur eigene Anhänge können verschickt werden.';
  end if;
  new.mentions := array(select m.id from public.members m where m.id = any (new.mentions) order by m.id);
  return new;
end;
$$;

create or replace trigger messages_guard_insert before insert on public.messages
  for each row execute function private.guard_messages_insert();

create or replace function private.guard_messages_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if (new.body, new.mentions) is distinct from (old.body, old.mentions) then
    if old.author_id is distinct from private.current_member_id() then
      raise exception using errcode = '42501', message = 'Fremde Nachrichten können nicht bearbeitet werden.';
    end if;
    if old.deleted_at is not null then
      raise exception using errcode = 'P0001', message = 'Die Nachricht liegt im Papierkorb.';
    end if;
    if char_length(btrim(new.body)) = 0 and old.attachment_id is null then
      raise exception using errcode = 'P0001', message = 'Eine Nachricht braucht Text.';
    end if;
    new.mentions := array(select m.id from public.members m where m.id = any (new.mentions) order by m.id);
    new.version := old.version + 1;
    new.edited_at := now();
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create or replace trigger messages_guard_update before update on public.messages
  for each row execute function private.guard_messages_update();

create or replace function private.record_message_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    insert into public.message_versions (message_id, version, body, changed_at)
    values (old.id, old.version, old.body, coalesce(old.edited_at, old.created_at))
    on conflict (message_id, version) do nothing;
  end if;
  return null;
end;
$$;

create or replace trigger messages_record_version after update on public.messages
  for each row execute function private.record_message_version();

-- ---------------------------------------------------------------------------
-- Slots: nur zum offenen Termin, Reihenfolge nur durch den Moderator
-- ---------------------------------------------------------------------------
create or replace function private.guard_slots_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if not exists (select 1 from public.meetings m where m.id = new.meeting_id and m.status = 'open') then
    raise exception using errcode = 'P0001', message = 'Slots gehen nur zum offenen Termin.';
  end if;
  return new;
end;
$$;

create or replace trigger talk_slots_guard_insert before insert on public.talk_slots
  for each row execute function private.guard_slots_insert();

create or replace function private.guard_slots_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if not exists (select 1 from public.meetings m where m.id = old.meeting_id and m.status = 'open') then
    raise exception using errcode = 'P0001', message = 'Slots archivierter Termine bleiben unverändert.';
  end if;
  if new.position is distinct from old.position and not private.is_moderator() then
    raise exception using errcode = '42501', message = 'Die Reihenfolge legt der Moderator fest.';
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create or replace trigger talk_slots_guard_update before update on public.talk_slots
  for each row execute function private.guard_slots_update();

-- Live-Benachrichtigung für die neuen Tabellen (nur Tabelle und Schlüssel, keine Inhalte).
create or replace trigger talk_slots_broadcast after insert or update on public.talk_slots
  for each row execute function private.broadcast_change('id');
create or replace trigger messages_broadcast after insert or update on public.messages
  for each row execute function private.broadcast_change('id');
create or replace trigger message_reactions_broadcast after insert or update on public.message_reactions
  for each row execute function private.broadcast_change('message_id');
create or replace trigger attachments_broadcast after insert or update on public.attachments
  for each row execute function private.broadcast_change('id');
create or replace trigger link_previews_broadcast after insert or update on public.link_previews
  for each row execute function private.broadcast_change('url');

-- ---------------------------------------------------------------------------
-- Push: Empfänger ermitteln, in die Warteschlange legen, Edge Function „push“ anstoßen.
-- ---------------------------------------------------------------------------

-- Ruft eine Edge Function über pg_net auf (asynchron nach dem Abschluss der Transaktion).
-- Ohne pg_net oder ohne Eintrag in private.runtime_config passiert nichts.
create or replace function private.kick_function(p_name text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_config private.runtime_config;
begin
  select * into v_config from private.runtime_config where id = 1;
  if not found or to_regnamespace('net') is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 8000)'
  using rtrim(v_config.functions_url, '/') || '/' || p_name,
        '{}'::jsonb,
        jsonb_build_object('Content-Type', 'application/json', 'apikey', v_config.publishable_key);
exception when others then
  raise warning 'Edge Function % nicht erreichbar: %', p_name, sqlerrm;
end;
$$;

create or replace function private.restoring()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('stammtisch.restore', true), '') = 'on'
$$;

create or replace function private.has_push(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.push_subscriptions s where s.member_id = p_member_id and s.disabled_at is null
  )
$$;

create or replace function private.notify_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author text;
  v_preview text;
  v_url text;
begin
  if private.restoring() then
    return null;
  end if;
  select display_name into v_author from public.members where id = new.author_id;
  v_preview := left(coalesce(nullif(btrim(new.body), ''), 'Anhang'), 160);
  v_url := case
    when new.idea_id is not null then '#/ideen?karte=' || new.idea_id
    when new.contribution_id is not null then '#/stammtisch?beitrag=' || new.contribution_id
    else '#/chat?nachricht=' || new.id
  end;
  insert into private.push_outbox (member_id, title, body, url, tag)
  select distinct on (r.member_id) r.member_id, r.title, v_preview, v_url, 'nachricht-' || new.id
  from (
    select unnest(new.mentions) as member_id, 1 as priority, v_author || ' hat dich erwähnt' as title
    union all
    select m.author_id, 2, v_author || ' hat dir geantwortet' from public.messages m where m.id = new.reply_to_id
    union all
    select i.author_id, 3, v_author || ' zu deiner Karte „' || left(i.title, 40) || '“'
    from public.ideas i where i.id = new.idea_id
    union all
    select c.author_id, 3, v_author || ' zu deinem Beitrag „' || left(c.title, 40) || '“'
    from public.contributions c where c.id = new.contribution_id
    union all
    select mb.id, 4, v_author || ' im Stammtisch-Chat' from public.members mb where mb.notify_chat_all
  ) r
  where r.member_id is distinct from new.author_id and private.has_push(r.member_id)
  order by r.member_id, r.priority;
  if found then
    perform private.kick_function('push');
  end if;
  return null;
end;
$$;

create or replace trigger messages_notify after insert on public.messages
  for each row execute function private.notify_message();

create or replace function private.notify_follow_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.restoring() or new.parent_id is null then
    return null;
  end if;
  insert into private.push_outbox (member_id, title, body, url, tag)
  select p.author_id,
         (select display_name from public.members where id = new.author_id) || ' hat deine Karte weiterentwickelt',
         '„' || left(new.title, 80) || '“ baut auf „' || left(p.title, 60) || '“ auf',
         '#/ideen?karte=' || new.id,
         'karte-' || new.id
  from public.ideas p
  where p.id = new.parent_id and p.author_id <> new.author_id and private.has_push(p.author_id);
  if found then
    perform private.kick_function('push');
  end if;
  return null;
end;
$$;

create or replace trigger ideas_notify_follow_up after insert on public.ideas
  for each row execute function private.notify_follow_up();

-- Neuer Termin (erstmals mit Datum) oder Terminänderung: alle außer dem, der geändert hat.
create or replace function private.notify_meeting_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.meeting_changes;
  v_when text;
begin
  if private.restoring() or new.status <> 'open'
     or (new.starts_at is not distinct from old.starts_at and new.location is not distinct from old.location) then
    return null;
  end if;
  select * into v_change from public.meeting_changes c
  where c.meeting_id = new.id order by c.version desc limit 1;
  v_when := case when new.starts_at is null then 'Datum offen'
                 else to_char(new.starts_at at time zone 'Europe/Berlin', 'DD.MM.YYYY, HH24:MI "Uhr"') end;
  insert into private.push_outbox (member_id, title, body, url, tag)
  select mb.id,
         case when old.starts_at is null and new.starts_at is not null then 'Neuer Termin' else 'Termin geändert' end,
         v_when || coalesce(nullif(' · ' || new.location, ' · '), '') || coalesce(' – „' || left(v_change.reason, 100) || '“', ''),
         '#/stammtisch?termin=' || new.id,
         'termin-' || new.id
  from public.members mb
  where mb.id is distinct from v_change.changed_by and private.has_push(mb.id);
  if found then
    perform private.kick_function('push');
  end if;
  return null;
end;
$$;

create or replace trigger meetings_notify_change after update on public.meetings
  for each row execute function private.notify_meeting_change();

-- ---------------------------------------------------------------------------
-- Interne Abläufe mit eigener Berechtigungsprüfung (security definer in private)
-- ---------------------------------------------------------------------------
create or replace function private.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
begin
  insert into private.push_subscriptions (member_id, endpoint, p256dh, auth, user_agent)
  values (v_me, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
  set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth,
      user_agent = excluded.user_agent, disabled_at = null;
end;
$$;

create or replace function private.remove_push_subscription(p_endpoint text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update private.push_subscriptions set disabled_at = now()
  where endpoint = p_endpoint and member_id = private.require_member() and disabled_at is null
$$;

create or replace function private.push_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'devices', (select count(*) from private.push_subscriptions s
                where s.member_id = private.require_member() and s.disabled_at is null)
  )
$$;

-- Prüft für die Edge Function „anhang“, ob der Aufrufer Teilnehmer ist, und liefert den Speicherpfad.
create or replace function private.attachment_access(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.attachments;
begin
  select * into v_row from public.attachments where id = p_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Den Anhang gibt es nicht.';
  end if;
  return jsonb_build_object(
    'path', v_row.storage_path, 'mime_type', v_row.mime_type, 'size_bytes', v_row.size_bytes,
    'mine', v_row.author_id = v_me, 'uploaded', v_row.uploaded_at is not null
  );
end;
$$;

create or replace function private.confirm_attachment(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.attachments set uploaded_at = coalesce(uploaded_at, now())
  where id = p_id and author_id = private.require_member();
  if not found then
    raise exception using errcode = '42501', message = 'Nur eigene Anhänge können bestätigt werden.';
  end if;
end;
$$;

grant execute on function private.save_push_subscription(text, text, text, text) to anon;
grant execute on function private.remove_push_subscription(text) to anon;
grant execute on function private.push_status() to anon;
grant execute on function private.attachment_access(uuid) to anon;
grant execute on function private.confirm_attachment(uuid) to anon;

-- ---------------------------------------------------------------------------
-- Öffentliche Schnittstelle für Teilnehmer (security invoker)
-- ---------------------------------------------------------------------------
create or replace function public.send_message(
  p_id uuid, p_idea_id uuid, p_contribution_id uuid, p_body text,
  p_reply_to_id uuid default null, p_mentions uuid[] default '{}', p_attachment_id uuid default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.messages;
begin
  insert into public.messages (id, idea_id, contribution_id, author_id, body, reply_to_id, mentions, attachment_id)
  values (p_id, p_idea_id, p_contribution_id, v_me, private.clean_text(p_body), p_reply_to_id,
          coalesce(p_mentions, '{}'), p_attachment_id)
  on conflict (id) do nothing;
  select * into v_row from public.messages where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.edit_message(p_id uuid, p_body text, p_mentions uuid[], p_expected_version integer)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_current public.messages;
  v_row public.messages;
begin
  select * into v_current from public.messages where id = p_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Die Nachricht gibt es nicht mehr.';
  end if;
  if v_current.author_id <> v_me then
    raise exception using errcode = '42501', message = 'Fremde Nachrichten können nicht bearbeitet werden.';
  end if;
  if v_current.version <> p_expected_version then
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  update public.messages set body = private.clean_text(p_body), mentions = coalesce(p_mentions, '{}')
  where id = p_id and version = p_expected_version
  returning * into v_row;
  if not found then
    select * into v_current from public.messages where id = p_id;
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.set_message_reaction(p_message_id uuid, p_emoji text, p_active boolean)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.message_reactions;
begin
  insert into public.message_reactions (message_id, member_id, emoji, active)
  values (p_message_id, v_me, p_emoji, p_active)
  on conflict (message_id, member_id, emoji) do update set active = excluded.active, updated_at = now()
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.mark_chat_read()
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row public.members;
begin
  update public.members set chat_read_at = now() where id = private.require_member() returning * into v_row;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Liefert das Ende des vorigen Besuchs und setzt es auf jetzt („Neu seit meinem letzten Besuch“).
create or replace function public.mark_visit()
returns timestamptz
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_previous timestamptz;
begin
  select seen_until into v_previous from public.members where id = v_me;
  update public.members set seen_until = now() where id = v_me;
  return v_previous;
end;
$$;

create or replace function public.set_notify_chat_all(p_enabled boolean)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row public.members;
begin
  update public.members set notify_chat_all = coalesce(p_enabled, false)
  where id = private.require_member() returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.set_pinned_idea(p_idea_id uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_settings public.app_settings;
begin
  perform private.require_moderator();
  if p_idea_id is not null
     and not exists (select 1 from public.ideas i where i.id = p_idea_id and i.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Die Karte ist nicht mehr vorhanden.';
  end if;
  update public.app_settings set pinned_idea_id = p_idea_id where id = 1 returning * into v_settings;
  return to_jsonb(v_settings);
end;
$$;

create or replace function public.add_slot(p_id uuid, p_meeting_id uuid, p_title text, p_duration_minutes integer)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.talk_slots;
begin
  insert into public.talk_slots (id, meeting_id, title, duration_minutes, author_id)
  values (p_id, p_meeting_id, private.clean_text(p_title), p_duration_minutes, v_me)
  on conflict (id) do nothing;
  select * into v_row from public.talk_slots where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Reihenfolge der Slots: Position = Stelle in p_ids; nicht genannte Slots verlieren ihre Position.
create or replace function public.set_slot_order(p_meeting_id uuid, p_ids uuid[])
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  perform private.require_moderator();
  update public.talk_slots s
  set position = o.pos
  from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as o(id, pos)
  where s.id = o.id and s.meeting_id = p_meeting_id and s.position is distinct from o.pos::integer;
  update public.talk_slots s set position = null
  where s.meeting_id = p_meeting_id and s.position is not null and not (s.id = any (coalesce(p_ids, '{}'::uuid[])));
  return jsonb_build_object('status', 'ok');
end;
$$;

-- Meldet einen Anhang an; die Datei lädt der Browser danach über die Edge Function „anhang“ hoch.
create or replace function public.register_attachment(p_id uuid, p_kind text, p_mime_type text, p_size_bytes integer, p_file_name text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_safe text := left(nullif(regexp_replace(lower(private.clean_text(p_file_name)), '[^a-z0-9._-]+', '-', 'g'), ''), 80);
  v_row public.attachments;
begin
  insert into public.attachments (id, author_id, kind, mime_type, size_bytes, file_name, storage_path)
  values (p_id, v_me, p_kind, lower(p_mime_type), p_size_bytes, left(private.clean_text(p_file_name), 120),
          p_id::text || '/' || coalesce(v_safe, 'datei'))
  on conflict (id) do nothing;
  select * into v_row from public.attachments where id = p_id and author_id = v_me;
  if not found then
    raise exception using errcode = '42501', message = 'Der Anhang gehört jemand anderem.';
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.confirm_attachment(p_id uuid)
returns void language sql volatile security invoker set search_path = ''
as $$ select private.confirm_attachment(p_id) $$;

create or replace function public.attachment_access(p_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.attachment_access(p_id) $$;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language sql volatile security invoker set search_path = ''
as $$ select private.save_push_subscription(p_endpoint, p_p256dh, p_auth, p_user_agent) $$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql volatile security invoker set search_path = ''
as $$ select private.remove_push_subscription(p_endpoint) $$;

create or replace function public.push_status()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.push_status() $$;

-- ---------------------------------------------------------------------------
-- Dienstfunktionen für die Edge Functions (nur service_role)
-- ---------------------------------------------------------------------------
create or replace function public.export_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.export_tables() || jsonb_build_object(
    'private', jsonb_build_object(
      'member_tokens', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from private.member_tokens t)
    )
  )
$$;

-- Holt bis zu p_limit fällige Benachrichtigungen samt Empfängergeräten und markiert sie als in Arbeit.
create or replace function public.push_claim_batch(p_limit integer default 50)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  with due as (
    select o.id from private.push_outbox o
    where o.sent_at is null and o.attempts < 5
      and (o.claimed_at is null or o.claimed_at < now() - interval '2 minutes')
    order by o.id
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  ), claimed as (
    update private.push_outbox o set claimed_at = now(), attempts = o.attempts + 1
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'body', c.body, 'url', c.url, 'tag', c.tag,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from private.push_subscriptions s where s.member_id = c.member_id and s.disabled_at is null
    ), '[]'::jsonb)
  ) order by c.id), '[]'::jsonb)
  from claimed c
$$;

-- Ergebnis des Versands: zugestellte Einträge, Fehler je Eintrag, abgelaufene Geräte (abgeschaltet, nicht gelöscht).
create or replace function public.push_report(p_sent bigint[], p_failed jsonb, p_gone text[], p_delivered text[])
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  update private.push_outbox set sent_at = now(), last_error = null where id = any (coalesce(p_sent, '{}'));
  update private.push_outbox o set last_error = left(f.value ->> 'error', 500)
  from jsonb_array_elements(coalesce(p_failed, '[]'::jsonb)) f
  where o.id = (f.value ->> 'id')::bigint;
  update private.push_subscriptions set disabled_at = now()
  where endpoint = any (coalesce(p_gone, '{}')) and disabled_at is null;
  update private.push_subscriptions set last_success_at = now()
  where endpoint = any (coalesce(p_delivered, '{}'));
end;
$$;

create or replace function public.store_link_preview(
  p_url text, p_title text, p_description text, p_image_url text, p_site_name text, p_status text
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row public.link_previews;
begin
  insert into public.link_previews (url, title, description, image_url, site_name, status, fetched_at)
  values (p_url, left(p_title, 300), left(p_description, 600), p_image_url, left(p_site_name, 120), p_status, now())
  on conflict (url) do update
  set title = excluded.title, description = excluded.description, image_url = excluded.image_url,
      site_name = excluded.site_name, status = excluded.status, fetched_at = excluded.fetched_at
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- ---------------------------------------------------------------------------
-- Wiederherstellung aus einer Sicherungsdatei (nur im SQL-Editor, siehe README).
-- Fügt fehlende Zeilen ein, überschreibt nichts; ein leerer Platzhalter-Termin weicht dem gesicherten.
-- ---------------------------------------------------------------------------
create or replace function private.restore_snapshot(p_snapshot jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tables text[] := array[
    'members', 'logo_candidates', 'logo_votes', 'attachments', 'ideas', 'idea_versions', 'idea_positions',
    'idea_links', 'meetings', 'meeting_changes', 'contributions', 'talk_slots', 'comments', 'reactions',
    'messages', 'message_versions', 'message_reactions', 'link_previews'
  ];
  v_table text;
  v_count integer;
  v_result jsonb := '{}'::jsonb;
  v_settings jsonb := p_snapshot -> 'tables' -> 'app_settings' -> 0;
begin
  if p_snapshot -> 'tables' is null then
    raise exception 'Keine Sicherungsdatei: Schlüssel "tables" fehlt.';
  end if;
  perform set_config('stammtisch.restore', 'on', true);
  set constraints all deferred;
  if exists (select 1 from jsonb_array_elements(p_snapshot -> 'tables' -> 'meetings') m where m.value ->> 'status' = 'open') then
    delete from public.meetings m
    where m.status = 'open'
      and not exists (select 1 from public.contributions c where c.meeting_id = m.id)
      and not exists (select 1 from public.talk_slots s where s.meeting_id = m.id)
      and not exists (select 1 from public.meeting_changes c where c.meeting_id = m.id)
      and not exists (select 1 from public.meetings n where n.previous_meeting_id = m.id)
      and not exists (select 1 from jsonb_array_elements(p_snapshot -> 'tables' -> 'meetings') s where (s.value ->> 'id')::uuid = m.id);
  end if;
  foreach v_table in array v_tables loop
    execute format(
      'insert into public.%1$I overriding system value select * from jsonb_populate_recordset(null::public.%1$I, $1) on conflict do nothing',
      v_table
    ) using coalesce(p_snapshot -> 'tables' -> v_table, '[]'::jsonb);
    get diagnostics v_count = row_count;
    v_result := v_result || jsonb_build_object(v_table, v_count);
  end loop;
  if v_settings is not null then
    update public.app_settings s
    set project_title = coalesce(v_settings ->> 'project_title', s.project_title),
        logo_results_released_at = (v_settings ->> 'logo_results_released_at')::timestamptz,
        winning_logo_id = (v_settings ->> 'winning_logo_id')::uuid,
        pinned_idea_id = (v_settings ->> 'pinned_idea_id')::uuid
    where s.id = 1;
  end if;
  insert into private.member_tokens
  select * from jsonb_populate_recordset(null::private.member_tokens, coalesce(p_snapshot -> 'private' -> 'member_tokens', '[]'::jsonb))
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_result || jsonb_build_object('member_tokens', v_count);
end;
$$;

-- ---------------------------------------------------------------------------
-- Ausführungsrechte
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, authenticated;
revoke execute on function
  public.send_message(uuid, uuid, uuid, text, uuid, uuid[], uuid),
  public.edit_message(uuid, text, uuid[], integer),
  public.set_message_reaction(uuid, text, boolean),
  public.mark_chat_read(),
  public.mark_visit(),
  public.set_notify_chat_all(boolean),
  public.set_pinned_idea(uuid),
  public.add_slot(uuid, uuid, text, integer),
  public.set_slot_order(uuid, uuid[]),
  public.register_attachment(uuid, text, text, integer, text),
  public.confirm_attachment(uuid),
  public.attachment_access(uuid),
  public.save_push_subscription(text, text, text, text),
  public.remove_push_subscription(text),
  public.push_status(),
  public.export_snapshot(),
  public.push_claim_batch(integer),
  public.push_report(bigint[], jsonb, text[], text[]),
  public.store_link_preview(text, text, text, text, text, text)
from public, anon, authenticated;

grant execute on function
  public.send_message(uuid, uuid, uuid, text, uuid, uuid[], uuid),
  public.edit_message(uuid, text, uuid[], integer),
  public.set_message_reaction(uuid, text, boolean),
  public.mark_chat_read(),
  public.mark_visit(),
  public.set_notify_chat_all(boolean),
  public.set_pinned_idea(uuid),
  public.add_slot(uuid, uuid, text, integer),
  public.set_slot_order(uuid, uuid[]),
  public.register_attachment(uuid, text, text, integer, text),
  public.confirm_attachment(uuid),
  public.attachment_access(uuid),
  public.save_push_subscription(text, text, text, text),
  public.remove_push_subscription(text),
  public.push_status()
to anon;

-- Edge Functions arbeiten mit dem geheimen Schlüssel (Rolle service_role).
grant usage on schema private to service_role;
grant execute on function private.export_tables() to service_role;
grant select on private.member_tokens to service_role;
grant select, update on private.push_outbox, private.push_subscriptions to service_role;
grant execute on function
  public.export_snapshot(),
  public.push_claim_batch(integer),
  public.push_report(bigint[], jsonb, text[], text[]),
  public.store_link_preview(text, text, text, text, text, text)
to service_role;
grant select on all tables in schema public to service_role;
grant insert, update on public.link_previews to service_role;
