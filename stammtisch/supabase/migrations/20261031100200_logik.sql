-- Auslöser (Schutzregeln, Versionshistorie, Live-Benachrichtigung) und Schnittstellen-Funktionen.
-- Schreibende Funktionen in public laufen mit den Rechten des Aufrufers (security invoker),
-- damit die Zugriffsregeln greifen. Nur Abläufe, die fremde Zeilen anfassen müssen
-- (Beitritt, Abstimmung, Archivierung, Sicherung), laufen als security definer im Schema private
-- und prüfen die Berechtigung selbst.

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------------
create or replace function private.require_member()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_me uuid := private.current_member_id();
begin
  if v_me is null then
    raise exception using errcode = '42501', message = 'Nicht angemeldet. Bitte erneut mit dem Einladungscode beitreten.';
  end if;
  return v_me;
end;
$$;

create or replace function private.require_moderator()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
begin
  if not private.is_moderator() then
    raise exception using errcode = '42501', message = 'Nur der Moderator darf das.';
  end if;
  return v_me;
end;
$$;

create or replace function private.normalize_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function private.clean_text(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(coalesce(p_text, ''))
$$;

-- Schlagwörter vereinheitlichen: klein, ohne führendes #, ohne Doppelte, höchstens 6 zu je 24 Zeichen.
create or replace function private.clean_tags(p_tags text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(t.tag order by t.first_pos), '{}'::text[])
  from (
    select left(lower(btrim(ltrim(btrim(raw), '#'))), 24) as tag, min(pos) as first_pos
    from unnest(coalesce(p_tags, '{}'::text[])) with ordinality u(raw, pos)
    where btrim(ltrim(btrim(raw), '#')) <> ''
    group by 1
    order by min(pos)
    limit 6
  ) t
$$;

-- Schlüssel für die Begrenzung von Fehlversuchen: Adresse des Aufrufers laut Gateway.
create or replace function private.client_key()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    private.request_header('cf-connecting-ip'),
    btrim(split_part(private.request_header('x-forwarded-for'), ',', 1)),
    'unbekannt'
  )
$$;

create or replace function private.too_many_failures(p_client_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) >= 8
  from private.join_attempts a
  where a.client_key = p_client_key
    and not a.succeeded
    and a.created_at > now() - interval '15 minutes'
$$;

-- Prüft Übergänge beim weichen Löschen: löschen dürfen Ersteller und Moderator, wiederherstellen nur der Moderator.
create or replace function private.check_soft_delete(p_author_id uuid, p_old timestamptz, p_new timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_old is null and p_new is not null then
    if p_author_id is distinct from private.current_member_id() and not private.is_moderator() then
      raise exception using errcode = '42501', message = 'Löschen dürfen nur Ersteller und Moderator.';
    end if;
  elsif p_old is not null and p_new is null then
    if not private.is_moderator() then
      raise exception using errcode = '42501', message = 'Wiederherstellen darf nur der Moderator.';
    end if;
  elsif p_old is not null and p_new is distinct from p_old then
    raise exception using errcode = 'P0001', message = 'Der Löschzeitpunkt kann nicht geändert werden.';
  end if;
end;
$$;

-- Setzt Löschzeitpunkt und Löschenden serverseitig.
create or replace function private.stamp_soft_delete(p_old_deleted timestamptz, p_new_deleted timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_old_deleted is null and p_new_deleted is not null then now()
    else p_new_deleted
  end
$$;

grant execute on function private.require_member() to anon;
grant execute on function private.require_moderator() to anon;
grant execute on function private.normalize_code(text) to anon;
grant execute on function private.clean_text(text) to anon;
grant execute on function private.clean_tags(text[]) to anon;
grant execute on function private.check_soft_delete(uuid, timestamptz, timestamptz) to anon;
grant execute on function private.stamp_soft_delete(timestamptz, timestamptz) to anon;

-- ---------------------------------------------------------------------------
-- Schutzregeln als Auslöser. Sie greifen nur für Aufrufe über die Schnittstelle
-- (current_user anon); Systemfunktionen als Tabelleneigentümer überspringen sie.
-- ---------------------------------------------------------------------------
create or replace function private.guard_ideas_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if (new.title, new.body, new.tags) is distinct from (old.title, old.body, old.tags) then
    if old.author_id is distinct from private.current_member_id() then
      raise exception using errcode = '42501', message = 'Fremde Karten können nicht bearbeitet werden.';
    end if;
    if old.deleted_at is not null then
      raise exception using errcode = 'P0001', message = 'Die Karte liegt im Papierkorb.';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create trigger ideas_guard_update before update on public.ideas
  for each row execute function private.guard_ideas_update();

create or replace function private.guard_links_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if (select count(*) from public.ideas i where i.id in (new.source_id, new.target_id) and i.deleted_at is null) <> 2 then
    raise exception using errcode = 'P0001', message = 'Beide Karten müssen vorhanden sein.';
  end if;
  return new;
end;
$$;

create trigger idea_links_guard_insert before insert on public.idea_links
  for each row execute function private.guard_links_insert();

create or replace function private.guard_links_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.label is distinct from old.label and old.author_id is distinct from private.current_member_id() then
    raise exception using errcode = '42501', message = 'Fremde Verknüpfungen können nicht umbenannt werden.';
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create trigger idea_links_guard_update before update on public.idea_links
  for each row execute function private.guard_links_update();

create or replace function private.guard_comments_insert()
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
  return new;
end;
$$;

create trigger comments_guard_insert before insert on public.comments
  for each row execute function private.guard_comments_insert();

create or replace function private.guard_comments_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create trigger comments_guard_update before update on public.comments
  for each row execute function private.guard_comments_update();

create or replace function private.guard_contributions_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if not exists (select 1 from public.meetings m where m.id = new.meeting_id and m.status = 'open') then
    raise exception using errcode = 'P0001', message = 'Beiträge gehen nur zum offenen Termin.';
  end if;
  if new.idea_id is not null
     and not exists (select 1 from public.ideas i where i.id = new.idea_id and i.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Die verknüpfte Karte ist nicht mehr vorhanden.';
  end if;
  return new;
end;
$$;

create trigger contributions_guard_insert before insert on public.contributions
  for each row execute function private.guard_contributions_insert();

create or replace function private.guard_contributions_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_me uuid;
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  v_me := private.current_member_id();
  if not exists (select 1 from public.meetings m where m.id = old.meeting_id and m.status = 'open') then
    raise exception using errcode = 'P0001', message = 'Beiträge archivierter Termine bleiben unverändert.';
  end if;
  if (new.kind, new.title, new.body, new.idea_id, new.tags) is distinct from (old.kind, old.title, old.body, old.idea_id, old.tags) then
    if old.author_id is distinct from v_me then
      raise exception using errcode = '42501', message = 'Fremde Beiträge können nicht bearbeitet werden.';
    end if;
    if old.deleted_at is not null then
      raise exception using errcode = 'P0001', message = 'Der Beitrag liegt im Papierkorb.';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  if new.status is distinct from old.status then
    if new.status not in ('offen', 'erledigt') or old.status = 'uebertragen' then
      raise exception using errcode = 'P0001', message = 'Dieser Status kann nicht gesetzt werden.';
    end if;
    if old.author_id is distinct from v_me and not private.is_moderator() then
      raise exception using errcode = '42501', message = 'Den Status ändern nur Ersteller und Moderator.';
    end if;
    new.updated_at := now();
  end if;
  perform private.check_soft_delete(old.author_id, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then v_me
                         else old.deleted_by end;
  return new;
end;
$$;

create trigger contributions_guard_update before update on public.contributions
  for each row execute function private.guard_contributions_update();

-- Ein Termin ändert sich nur zusammen mit einem Eintrag im Änderungsprotokoll (mit Begründung).
create or replace function private.guard_meetings_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.version <> old.version + 1 then
    raise exception using errcode = 'P0001', message = 'Der Termin wurde inzwischen geändert.';
  end if;
  if not exists (
    select 1 from public.meeting_changes c
    where c.meeting_id = new.id and c.version = new.version
      and c.changed_by = private.current_member_id()
      and c.new_starts_at is not distinct from new.starts_at
      and c.new_location is not distinct from new.location
  ) then
    raise exception using errcode = 'P0001', message = 'Terminänderungen brauchen eine Begründung.';
  end if;
  return new;
end;
$$;

create trigger meetings_guard_update before update on public.meetings
  for each row execute function private.guard_meetings_update();

create or replace function private.guard_logo_candidates_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if old.deleted_at is null and new.deleted_at is not null
     and exists (select 1 from public.app_settings s where s.winning_logo_id = old.id) then
    raise exception using errcode = 'P0001', message = 'Das gewählte Logo kann nicht gelöscht werden.';
  end if;
  perform private.check_soft_delete(old.created_by, old.deleted_at, new.deleted_at);
  new.deleted_at := private.stamp_soft_delete(old.deleted_at, new.deleted_at);
  new.deleted_by := case when new.deleted_at is null then null
                         when old.deleted_at is null then private.current_member_id()
                         else old.deleted_by end;
  return new;
end;
$$;

create trigger logo_candidates_guard_update before update on public.logo_candidates
  for each row execute function private.guard_logo_candidates_update();

create or replace function private.stamp_settings_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.updated_at := now();
    new.updated_by := private.current_member_id();
  end if;
  return new;
end;
$$;

create trigger app_settings_stamp_update before update on public.app_settings
  for each row execute function private.stamp_settings_update();

-- Versionshistorie: die abgelöste Fassung einer Karte wird aufbewahrt.
create or replace function private.record_idea_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.title is distinct from old.title or new.body is distinct from old.body then
    insert into public.idea_versions (idea_id, version, title, body, changed_by, changed_at)
    values (old.id, old.version, old.title, old.body, old.author_id, old.updated_at)
    on conflict (idea_id, version) do nothing;
  end if;
  return null;
end;
$$;

create trigger ideas_record_version after update on public.ideas
  for each row execute function private.record_idea_version();

-- Live-Benachrichtigung: nur Tabelle und Schlüssel, keine Inhalte.
-- Clients laden die Zeile danach mit ihrem eigenen Token (Zugriffsregeln greifen).
create or replace function private.broadcast_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('t', tg_table_name, 'id', to_jsonb(new) ->> tg_argv[0]),
      'change',
      'stammtisch',
      false
    );
  exception when others then
    raise warning 'Live-Benachrichtigung fehlgeschlagen: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger members_broadcast after insert or update on public.members
  for each row execute function private.broadcast_change('id');
create trigger app_settings_broadcast after insert or update on public.app_settings
  for each row execute function private.broadcast_change('id');
create trigger logo_candidates_broadcast after insert or update on public.logo_candidates
  for each row execute function private.broadcast_change('id');
create trigger ideas_broadcast after insert or update on public.ideas
  for each row execute function private.broadcast_change('id');
create trigger idea_positions_broadcast after insert or update on public.idea_positions
  for each row execute function private.broadcast_change('idea_id');
create trigger idea_links_broadcast after insert or update on public.idea_links
  for each row execute function private.broadcast_change('id');
create trigger meetings_broadcast after insert or update on public.meetings
  for each row execute function private.broadcast_change('id');
create trigger meeting_changes_broadcast after insert on public.meeting_changes
  for each row execute function private.broadcast_change('id');
create trigger contributions_broadcast after insert or update on public.contributions
  for each row execute function private.broadcast_change('id');
create trigger comments_broadcast after insert or update on public.comments
  for each row execute function private.broadcast_change('id');
create trigger reactions_broadcast after insert or update on public.reactions
  for each row execute function private.broadcast_change('id');

-- ---------------------------------------------------------------------------
-- Beitritt und Sitzung
-- ---------------------------------------------------------------------------
create or replace function private.join_stammtisch(p_invite_code text, p_display_name text, p_moderator_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client text := private.client_key();
  v_secrets private.secrets;
  v_name text := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_role text := 'member';
  v_member_id uuid;
  v_token text;
begin
  if private.too_many_failures(v_client) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  select * into v_secrets from private.secrets where id = 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_configured');
  end if;
  if v_secrets.invite_code_hash <> extensions.crypt(private.normalize_code(p_invite_code), v_secrets.invite_code_hash) then
    insert into private.join_attempts (client_key, succeeded) values (v_client, false);
    return jsonb_build_object('ok', false, 'reason', 'invite_code');
  end if;
  if nullif(btrim(coalesce(p_moderator_code, '')), '') is not null then
    if v_secrets.moderator_code_hash
       <> extensions.crypt(private.normalize_code(p_moderator_code), v_secrets.moderator_code_hash) then
      insert into private.join_attempts (client_key, succeeded) values (v_client, false);
      return jsonb_build_object('ok', false, 'reason', 'moderator_code');
    end if;
    v_role := 'moderator';
  end if;
  if char_length(v_name) not between 2 and 40 then
    return jsonb_build_object('ok', false, 'reason', 'name');
  end if;

  insert into public.members (display_name, role) values (v_name, v_role) returning id into v_member_id;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.member_tokens (token_hash, member_id)
  values (extensions.digest(v_token, 'sha256'), v_member_id);
  insert into private.join_attempts (client_key, succeeded) values (v_client, true);
  return jsonb_build_object('ok', true, 'member_id', v_member_id, 'token', v_token, 'role', v_role);
end;
$$;

create or replace function private.claim_moderator(p_moderator_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_client text := private.client_key();
  v_hash text;
begin
  if private.too_many_failures(v_client) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  select moderator_code_hash into v_hash from private.secrets where id = 1;
  if v_hash is null or v_hash <> extensions.crypt(private.normalize_code(p_moderator_code), v_hash) then
    insert into private.join_attempts (client_key, succeeded) values (v_client, false);
    return jsonb_build_object('ok', false, 'reason', 'moderator_code');
  end if;
  update public.members set role = 'moderator' where id = v_me;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function private.sign_out()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update private.member_tokens
  set revoked_at = now()
  where token_hash = extensions.digest(coalesce(private.request_header('x-stammtisch-token'), ''), 'sha256')
    and revoked_at is null
$$;

create or replace function private.set_invite_code(p_new_code text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_moderator();
  if char_length(private.normalize_code(p_new_code)) < 6 then
    raise exception using errcode = 'P0001', message = 'Der Einladungscode braucht mindestens 6 Buchstaben oder Ziffern.';
  end if;
  update private.secrets
  set invite_code_hash = extensions.crypt(private.normalize_code(p_new_code), extensions.gen_salt('bf')),
      updated_at = now()
  where id = 1;
end;
$$;

-- Einrichtung durch Daniel im SQL-Editor (nicht über die Schnittstelle erreichbar).
create or replace function private.configure_codes(p_invite_code text, p_moderator_code text, p_backup_token text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if char_length(private.normalize_code(p_invite_code)) < 6
     or char_length(private.normalize_code(p_moderator_code)) < 10
     or char_length(p_backup_token) < 32 then
    raise exception 'Einladungscode mindestens 6, Moderator-Code mindestens 10, Sicherungs-Token mindestens 32 Zeichen.';
  end if;
  insert into private.secrets (id, invite_code_hash, moderator_code_hash, backup_token_hash)
  values (
    1,
    extensions.crypt(private.normalize_code(p_invite_code), extensions.gen_salt('bf')),
    extensions.crypt(private.normalize_code(p_moderator_code), extensions.gen_salt('bf')),
    extensions.crypt(p_backup_token, extensions.gen_salt('bf'))
  )
  on conflict (id) do update
  set invite_code_hash = excluded.invite_code_hash,
      moderator_code_hash = excluded.moderator_code_hash,
      backup_token_hash = excluded.backup_token_hash,
      updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Logo-Abstimmung
-- ---------------------------------------------------------------------------
create or replace function private.logo_tally()
returns table (candidate_id uuid, votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, count(v.member_id)
  from public.logo_candidates c
  left join public.logo_votes v on v.candidate_id = c.id
  where c.deleted_at is null
  group by c.id
$$;

create or replace function private.cast_logo_votes(p_candidate_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_ids uuid[] := array(select distinct unnest(coalesce(p_candidate_ids, '{}'::uuid[])));
begin
  if exists (select 1 from public.app_settings s where s.logo_results_released_at is not null) then
    raise exception using errcode = 'P0001', message = 'Die Abstimmung ist bereits abgeschlossen.';
  end if;
  if exists (select 1 from public.logo_votes v where v.member_id = v_me) then
    raise exception using errcode = 'P0001', message = 'Du hast bereits abgestimmt.';
  end if;
  if (select count(*) from public.logo_candidates c where c.deleted_at is null) < 3 then
    raise exception using errcode = 'P0001', message = 'Die Abstimmung beginnt, sobald es mindestens 3 Kandidaten gibt.';
  end if;
  if cardinality(v_ids) <> 3 then
    raise exception using errcode = 'P0001', message = 'Bitte genau 3 verschiedene Kandidaten wählen.';
  end if;
  if (select count(*) from public.logo_candidates c where c.id = any (v_ids) and c.deleted_at is null) <> 3 then
    raise exception using errcode = 'P0001', message = 'Mindestens ein Kandidat ist nicht mehr verfügbar.';
  end if;
  insert into public.logo_votes (member_id, candidate_id)
  select v_me, unnest(v_ids);
end;
$$;

create or replace function private.logo_results()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_member();
  if not private.is_moderator()
     and not exists (select 1 from public.app_settings s where s.logo_results_released_at is not null) then
    raise exception using errcode = 'P0001', message = 'Die Ergebnisse sind noch nicht freigegeben.';
  end if;
  return jsonb_build_object(
    'voters', (select count(distinct v.member_id) from public.logo_votes v),
    'tally', coalesce((select jsonb_agg(jsonb_build_object('candidate_id', t.candidate_id, 'votes', t.votes)
                                         order by t.votes desc) from private.logo_tally() t), '[]'::jsonb)
  );
end;
$$;

create or replace function private.release_logo_results(p_winner_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_top bigint;
  v_tied uuid[];
begin
  perform private.require_moderator();
  if exists (select 1 from public.app_settings s where s.logo_results_released_at is not null) then
    raise exception using errcode = 'P0001', message = 'Die Ergebnisse sind bereits freigegeben.';
  end if;
  select max(t.votes) into v_top from private.logo_tally() t;
  if coalesce(v_top, 0) = 0 then
    raise exception using errcode = 'P0001', message = 'Es liegen noch keine Stimmen vor.';
  end if;
  v_tied := array(select t.candidate_id from private.logo_tally() t where t.votes = v_top order by t.candidate_id);
  if cardinality(v_tied) > 1 and (p_winner_id is null or not p_winner_id = any (v_tied)) then
    return jsonb_build_object('status', 'tie', 'candidates', to_jsonb(v_tied), 'votes', v_top);
  end if;
  if p_winner_id is not null and not p_winner_id = any (v_tied) then
    raise exception using errcode = 'P0001', message = 'Gewinner kann nur ein Kandidat mit den meisten Stimmen sein.';
  end if;
  update public.app_settings
  set logo_results_released_at = now(),
      winning_logo_id = coalesce(p_winner_id, v_tied[1]),
      updated_at = now(),
      updated_by = private.current_member_id()
  where id = 1;
  return jsonb_build_object('status', 'ok', 'winner', coalesce(p_winner_id, v_tied[1]));
end;
$$;

-- ---------------------------------------------------------------------------
-- Termine: Archivieren und Übertrag
-- ---------------------------------------------------------------------------
-- Ein Termin gilt als vorbei, wenn er vor mehr als 6 Stunden begonnen hat.
create or replace function private.archive_meeting_internal(p_meeting_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old public.meetings;
  v_next_id uuid;
  v_carried integer;
begin
  select * into v_old from public.meetings where id = p_meeting_id for update;
  if not found or v_old.status <> 'open' then
    return jsonb_build_object('archived', null);
  end if;
  update public.meetings set status = 'archived', archived_at = now() where id = v_old.id;
  insert into public.meetings (location, previous_meeting_id)
  values (v_old.location, v_old.id)
  returning id into v_next_id;

  with open_items as (
    select c.* from public.contributions c
    where c.meeting_id = v_old.id and c.status = 'offen' and c.deleted_at is null
  ), copies as (
    insert into public.contributions (meeting_id, kind, title, body, idea_id, author_id, tags, carried_from_id)
    select v_next_id, o.kind, o.title, o.body, o.idea_id, o.author_id, o.tags, o.id
    from open_items o
    returning id, carried_from_id
  ), carried_reactions as (
    insert into public.reactions (member_id, contribution_id, active)
    select r.member_id, k.id, true
    from copies k
    join public.reactions r on r.contribution_id = k.carried_from_id and r.active
    returning 1
  )
  select count(*) into v_carried from copies;

  update public.contributions
  set status = 'uebertragen', updated_at = now()
  where meeting_id = v_old.id and status = 'offen' and deleted_at is null;

  return jsonb_build_object('archived', v_old.id, 'next', v_next_id, 'carried', v_carried);
end;
$$;

create or replace function private.ensure_meeting_internal()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_due uuid;
  v_open uuid;
begin
  perform pg_advisory_xact_lock(hashtext('stammtisch.ensure_meeting'));
  for v_due in
    select m.id from public.meetings m
    where m.status = 'open' and m.starts_at is not null and m.starts_at < now() - interval '6 hours'
  loop
    perform private.archive_meeting_internal(v_due);
  end loop;
  select m.id into v_open from public.meetings m where m.status = 'open';
  if v_open is null then
    insert into public.meetings default values returning id into v_open;
  end if;
  return v_open;
end;
$$;

create or replace function private.ensure_meeting()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_member();
  return private.ensure_meeting_internal();
end;
$$;

create or replace function private.archive_meeting(p_meeting_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_moderator();
  perform pg_advisory_xact_lock(hashtext('stammtisch.ensure_meeting'));
  v_result := private.archive_meeting_internal(p_meeting_id);
  if v_result ->> 'archived' is null then
    raise exception using errcode = 'P0001', message = 'Dieser Termin ist nicht mehr offen.';
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sicherung: alle Tabellen als JSON. Reihenfolge = Einspielreihenfolge bei der Wiederherstellung.
-- Token-Hashes, Codes und Push-Abonnements bleiben bewusst außen vor.
-- ---------------------------------------------------------------------------
create or replace function private.export_tables()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'schema_version', 2,
    'tables', jsonb_build_object(
      'members', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.members t),
      'logo_candidates', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.logo_candidates t),
      'logo_votes', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.logo_votes t),
      'attachments', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.attachments t),
      'ideas', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.ideas t),
      'app_settings', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.app_settings t),
      'idea_versions', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.idea_versions t),
      'idea_positions', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.idea_positions t),
      'idea_links', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.idea_links t),
      'meetings', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.meetings t),
      'meeting_changes', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.meeting_changes t),
      'contributions', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.contributions t),
      'talk_slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.talk_slots t),
      'comments', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.comments t),
      'reactions', (select coalesce(jsonb_agg(to_jsonb(t) order by t.updated_at), '[]') from public.reactions t),
      'messages', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.messages t),
      'message_versions', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.message_versions t),
      'message_reactions', (select coalesce(jsonb_agg(to_jsonb(t) order by t.updated_at), '[]') from public.message_reactions t),
      'link_previews', (select coalesce(jsonb_agg(to_jsonb(t) order by t.fetched_at), '[]') from public.link_previews t)
    )
  )
$$;

-- ---------------------------------------------------------------------------
-- Tägliche Wartung über die Schnittstelle (mit Sicherungs-Token): fällige Archivierung und Export.
-- Die regelmäßige Sicherung läuft über pg_cron und die Edge Function „backup“ (Migration betrieb).
-- ---------------------------------------------------------------------------
create or replace function private.daily_maintenance(p_backup_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_client text := 'sicherung:' || private.client_key();
begin
  if private.too_many_failures(v_client) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  select backup_token_hash into v_hash from private.secrets where id = 1;
  if v_hash is null or v_hash <> extensions.crypt(coalesce(p_backup_token, ''), v_hash) then
    insert into private.join_attempts (client_key, succeeded) values (v_client, false);
    return jsonb_build_object('ok', false, 'reason', 'token');
  end if;
  perform private.ensure_meeting_internal();
  return jsonb_build_object('ok', true) || private.export_tables();
end;
$$;

grant execute on function private.join_stammtisch(text, text, text) to anon;
grant execute on function private.claim_moderator(text) to anon;
grant execute on function private.sign_out() to anon;
grant execute on function private.set_invite_code(text) to anon;
grant execute on function private.cast_logo_votes(uuid[]) to anon;
grant execute on function private.logo_results() to anon;
grant execute on function private.release_logo_results(uuid) to anon;
grant execute on function private.ensure_meeting() to anon;
grant execute on function private.archive_meeting(uuid) to anon;
grant execute on function private.daily_maintenance(text) to anon;

-- ---------------------------------------------------------------------------
-- Öffentliche Schnittstelle (security invoker)
-- ---------------------------------------------------------------------------
create or replace function public.join_stammtisch(p_invite_code text, p_display_name text, p_moderator_code text default null)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select private.join_stammtisch(p_invite_code, p_display_name, p_moderator_code) $$;

create or replace function public.claim_moderator(p_moderator_code text)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select private.claim_moderator(p_moderator_code) $$;

create or replace function public.sign_out()
returns void language sql volatile security invoker set search_path = ''
as $$ select private.sign_out() $$;

create or replace function public.set_invite_code(p_new_code text)
returns void language sql volatile security invoker set search_path = ''
as $$ select private.set_invite_code(p_new_code) $$;

create or replace function public.cast_logo_votes(p_candidate_ids uuid[])
returns void language sql volatile security invoker set search_path = ''
as $$ select private.cast_logo_votes(p_candidate_ids) $$;

create or replace function public.logo_results()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.logo_results() $$;

create or replace function public.release_logo_results(p_winner_id uuid default null)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select private.release_logo_results(p_winner_id) $$;

create or replace function public.ensure_meeting()
returns uuid language sql volatile security invoker set search_path = ''
as $$ select private.ensure_meeting() $$;

create or replace function public.archive_meeting(p_meeting_id uuid)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select private.archive_meeting(p_meeting_id) $$;

create or replace function public.daily_maintenance(p_backup_token text)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select private.daily_maintenance(p_backup_token) $$;

-- Sitzung prüfen und "zuletzt gesehen" setzen. Liefert null bei ungültigem Token.
create or replace function public.session_info()
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.current_member_id();
  v_member public.members;
begin
  if v_me is null then
    return null;
  end if;
  update public.members set last_seen_at = now()
  where id = v_me and last_seen_at < now() - interval '10 minutes';
  select * into v_member from public.members where id = v_me;
  return to_jsonb(v_member);
end;
$$;

create or replace function public.rename_me(p_display_name text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_name text := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_member public.members;
begin
  update public.members set display_name = v_name where id = v_me returning * into v_member;
  return to_jsonb(v_member);
end;
$$;

create or replace function public.set_project_title(p_title text)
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
  update public.app_settings set project_title = private.clean_text(p_title) where id = 1 returning * into v_settings;
  return to_jsonb(v_settings);
end;
$$;

create or replace function public.add_logo_candidate(p_id uuid, p_name text, p_image_data text, p_accent_color text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_moderator();
  v_row public.logo_candidates;
begin
  insert into public.logo_candidates (id, name, image_data, accent_color, created_by)
  values (p_id, private.clean_text(p_name), p_image_data, lower(p_accent_color), v_me)
  on conflict (id) do nothing;
  select * into v_row from public.logo_candidates where id = p_id;
  return to_jsonb(v_row) - 'image_data';
end;
$$;

-- Karten ----------------------------------------------------------------------
-- p_parent_id: Weiterentwicklung („baut auf … auf“), wird automatisch verknüpft.
-- p_source_message_id: Karte aus einer Chat-Nachricht („Daraus eine Karte machen“).
create or replace function public.create_idea(
  p_id uuid, p_title text, p_body text, p_x real default null, p_y real default null,
  p_parent_id uuid default null, p_tags text[] default '{}', p_source_message_id uuid default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.ideas;
begin
  if p_parent_id is not null
     and not exists (select 1 from public.ideas i where i.id = p_parent_id and i.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Die Karte, auf der aufgebaut wird, ist nicht mehr vorhanden.';
  end if;
  if p_source_message_id is not null
     and not exists (select 1 from public.messages m where m.id = p_source_message_id and m.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'Die Nachricht ist nicht mehr vorhanden.';
  end if;
  insert into public.ideas (id, title, body, author_id, parent_id, tags, source_message_id)
  values (p_id, private.clean_text(p_title), private.clean_text(p_body), v_me, p_parent_id,
          private.clean_tags(p_tags), p_source_message_id)
  on conflict (id) do nothing;
  if found and p_parent_id is not null then
    insert into public.idea_links (source_id, target_id, label, author_id)
    values (p_id, p_parent_id, 'baut auf', v_me);
  end if;
  if p_x is not null and p_y is not null then
    insert into public.idea_positions (idea_id, x, y, updated_by)
    values (p_id, p_x, p_y, v_me)
    on conflict (idea_id) do nothing;
  end if;
  select * into v_row from public.ideas where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- p_tags null lässt die Schlagwörter unverändert.
create or replace function public.update_idea(p_id uuid, p_title text, p_body text, p_expected_version integer, p_tags text[] default null)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_current public.ideas;
  v_row public.ideas;
begin
  select * into v_current from public.ideas where id = p_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Die Karte gibt es nicht mehr.';
  end if;
  if v_current.author_id <> v_me then
    raise exception using errcode = '42501', message = 'Fremde Karten können nicht bearbeitet werden.';
  end if;
  if v_current.version <> p_expected_version then
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  update public.ideas
  set title = private.clean_text(p_title), body = private.clean_text(p_body),
      tags = case when p_tags is null then tags else private.clean_tags(p_tags) end
  where id = p_id and version = p_expected_version
  returning * into v_row;
  if not found then
    select * into v_current from public.ideas where id = p_id;
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.move_idea(p_id uuid, p_x real, p_y real)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.idea_positions;
begin
  insert into public.idea_positions (idea_id, x, y, updated_by)
  values (p_id, p_x, p_y, v_me)
  on conflict (idea_id) do update set x = excluded.x, y = excluded.y, updated_by = excluded.updated_by, updated_at = now()
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.create_link(p_id uuid, p_source_id uuid, p_target_id uuid, p_label text default null)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.idea_links;
begin
  select * into v_row from public.idea_links
  where source_id = p_source_id and target_id = p_target_id and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
  end if;
  insert into public.idea_links (id, source_id, target_id, label, author_id)
  values (p_id, p_source_id, p_target_id, nullif(private.clean_text(p_label), ''), v_me)
  on conflict (id) do nothing;
  select * into v_row from public.idea_links where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.rename_link(p_id uuid, p_label text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row public.idea_links;
begin
  perform private.require_member();
  update public.idea_links set label = nullif(private.clean_text(p_label), '')
  where id = p_id returning * into v_row;
  if not found then
    raise exception using errcode = '42501', message = 'Nur der Ersteller kann die Verknüpfung umbenennen.';
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Kommentare und Daumen ------------------------------------------------------
create or replace function public.add_comment(p_id uuid, p_idea_id uuid, p_contribution_id uuid, p_body text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.comments;
begin
  insert into public.comments (id, idea_id, contribution_id, author_id, body)
  values (p_id, p_idea_id, p_contribution_id, v_me, private.clean_text(p_body))
  on conflict (id) do nothing;
  select * into v_row from public.comments where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.set_reaction(p_idea_id uuid, p_contribution_id uuid, p_active boolean, p_slot_id uuid default null)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.reactions;
begin
  if num_nonnulls(p_idea_id, p_contribution_id, p_slot_id) <> 1 then
    raise exception using errcode = 'P0001', message = 'Ein Daumen gilt genau einer Karte, einem Beitrag oder einem Slot.';
  end if;
  if p_idea_id is not null then
    insert into public.reactions (member_id, idea_id, active) values (v_me, p_idea_id, p_active)
    on conflict (member_id, idea_id) where idea_id is not null
    do update set active = excluded.active, updated_at = now()
    returning * into v_row;
  elsif p_slot_id is not null then
    insert into public.reactions (member_id, slot_id, active) values (v_me, p_slot_id, p_active)
    on conflict (member_id, slot_id) where slot_id is not null
    do update set active = excluded.active, updated_at = now()
    returning * into v_row;
  else
    insert into public.reactions (member_id, contribution_id, active) values (v_me, p_contribution_id, p_active)
    on conflict (member_id, contribution_id) where contribution_id is not null
    do update set active = excluded.active, updated_at = now()
    returning * into v_row;
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Termin -----------------------------------------------------------------------
create or replace function public.change_meeting(
  p_meeting_id uuid, p_starts_at timestamptz, p_location text, p_reason text, p_expected_version integer
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_current public.meetings;
  v_row public.meetings;
  v_location text := private.clean_text(p_location);
begin
  select * into v_current from public.meetings where id = p_meeting_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Den Termin gibt es nicht.';
  end if;
  if v_current.status <> 'open' then
    raise exception using errcode = 'P0001', message = 'Dieser Termin ist bereits archiviert.';
  end if;
  if v_current.version <> p_expected_version then
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  if char_length(private.clean_text(p_reason)) < 3 then
    raise exception using errcode = 'P0001', message = 'Bitte eine Begründung angeben (mindestens 3 Zeichen).';
  end if;
  if v_current.starts_at is not distinct from p_starts_at and v_current.location = v_location then
    raise exception using errcode = 'P0001', message = 'Es wurde nichts geändert.';
  end if;
  insert into public.meeting_changes
    (meeting_id, version, changed_by, reason, old_starts_at, new_starts_at, old_location, new_location)
  values
    (p_meeting_id, v_current.version + 1, v_me, private.clean_text(p_reason),
     v_current.starts_at, p_starts_at, v_current.location, v_location);
  update public.meetings
  set starts_at = p_starts_at, location = v_location, version = v_current.version + 1
  where id = p_meeting_id
  returning * into v_row;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Beiträge ---------------------------------------------------------------------
create or replace function public.add_contribution(
  p_id uuid, p_meeting_id uuid, p_kind text, p_title text, p_body text, p_idea_id uuid default null, p_tags text[] default '{}'
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_row public.contributions;
begin
  insert into public.contributions (id, meeting_id, kind, title, body, idea_id, author_id, tags)
  values (p_id, p_meeting_id, p_kind, private.clean_text(p_title), private.clean_text(p_body), p_idea_id, v_me,
          private.clean_tags(p_tags))
  on conflict (id) do nothing;
  select * into v_row from public.contributions where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.update_contribution(
  p_id uuid, p_kind text, p_title text, p_body text, p_idea_id uuid, p_expected_version integer, p_tags text[] default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_me uuid := private.require_member();
  v_current public.contributions;
  v_row public.contributions;
begin
  select * into v_current from public.contributions where id = p_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Den Beitrag gibt es nicht mehr.';
  end if;
  if v_current.author_id <> v_me then
    raise exception using errcode = '42501', message = 'Fremde Beiträge können nicht bearbeitet werden.';
  end if;
  if v_current.version <> p_expected_version then
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  update public.contributions
  set kind = p_kind, title = private.clean_text(p_title), body = private.clean_text(p_body), idea_id = p_idea_id,
      tags = case when p_tags is null then tags else private.clean_tags(p_tags) end
  where id = p_id and version = p_expected_version
  returning * into v_row;
  if not found then
    select * into v_current from public.contributions where id = p_id;
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current));
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

create or replace function public.set_contribution_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row public.contributions;
begin
  perform private.require_member();
  update public.contributions set status = p_status where id = p_id returning * into v_row;
  if not found then
    raise exception using errcode = '42501', message = 'Den Status ändern nur Ersteller und Moderator.';
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row));
end;
$$;

-- Papierkorb -------------------------------------------------------------------
create or replace function public.delete_item(p_kind text, p_id uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  perform private.require_member();
  case p_kind
    when 'idea' then
      update public.ideas set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(ideas.*) into v_row;
    when 'link' then
      update public.idea_links set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(idea_links.*) into v_row;
    when 'comment' then
      update public.comments set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(comments.*) into v_row;
    when 'contribution' then
      update public.contributions set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(contributions.*) into v_row;
    when 'logo' then
      update public.logo_candidates set deleted_at = now() where id = p_id and deleted_at is null
      returning to_jsonb(logo_candidates.*) - 'image_data' into v_row;
    when 'message' then
      update public.messages set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(messages.*) into v_row;
    when 'slot' then
      update public.talk_slots set deleted_at = now() where id = p_id and deleted_at is null returning to_jsonb(talk_slots.*) into v_row;
    else
      raise exception using errcode = 'P0001', message = 'Unbekannte Art.';
  end case;
  if v_row is null then
    raise exception using errcode = '42501', message = 'Nicht gefunden oder keine Berechtigung zum Löschen.';
  end if;
  return jsonb_build_object('status', 'ok', 'row', v_row);
end;
$$;

create or replace function public.restore_item(p_kind text, p_id uuid)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  perform private.require_moderator();
  case p_kind
    when 'idea' then
      update public.ideas set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(ideas.*) into v_row;
    when 'link' then
      update public.idea_links set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(idea_links.*) into v_row;
    when 'comment' then
      update public.comments set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(comments.*) into v_row;
    when 'contribution' then
      update public.contributions set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(contributions.*) into v_row;
    when 'logo' then
      update public.logo_candidates set deleted_at = null where id = p_id and deleted_at is not null
      returning to_jsonb(logo_candidates.*) - 'image_data' into v_row;
    when 'message' then
      update public.messages set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(messages.*) into v_row;
    when 'slot' then
      update public.talk_slots set deleted_at = null where id = p_id and deleted_at is not null returning to_jsonb(talk_slots.*) into v_row;
    else
      raise exception using errcode = 'P0001', message = 'Unbekannte Art.';
  end case;
  if v_row is null then
    raise exception using errcode = 'P0002', message = 'Nichts zum Wiederherstellen gefunden.';
  end if;
  return jsonb_build_object('status', 'ok', 'row', v_row);
end;
$$;

-- Ausführungsrechte: nur anon (Zugriff über die Schnittstelle mit veröffentlichbarem Schlüssel).
-- Neue Funktionen sind standardmäßig für PUBLIC ausführbar; das wird hier zurückgenommen,
-- die gezielten Freigaben an anon oben bleiben bestehen.
revoke execute on all functions in schema private from public, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.join_stammtisch(text, text, text),
  public.claim_moderator(text),
  public.sign_out(),
  public.set_invite_code(text),
  public.cast_logo_votes(uuid[]),
  public.logo_results(),
  public.release_logo_results(uuid),
  public.ensure_meeting(),
  public.archive_meeting(uuid),
  public.daily_maintenance(text),
  public.session_info(),
  public.rename_me(text),
  public.set_project_title(text),
  public.add_logo_candidate(uuid, text, text, text),
  public.create_idea(uuid, text, text, real, real, uuid, text[], uuid),
  public.update_idea(uuid, text, text, integer, text[]),
  public.move_idea(uuid, real, real),
  public.create_link(uuid, uuid, uuid, text),
  public.rename_link(uuid, text),
  public.add_comment(uuid, uuid, uuid, text),
  public.set_reaction(uuid, uuid, boolean, uuid),
  public.change_meeting(uuid, timestamptz, text, text, integer),
  public.add_contribution(uuid, uuid, text, text, text, uuid, text[]),
  public.update_contribution(uuid, text, text, text, uuid, integer, text[]),
  public.set_contribution_status(uuid, text),
  public.delete_item(text, uuid),
  public.restore_item(text, uuid)
to anon;
