-- Grundschema KI Stammtisch Münster: Tabellen, Indizes, Rechte, Zeilen-Zugriffsregeln.
-- Identität: Teilnehmer schicken ihr Token in der Kopfzeile x-stammtisch-token.
-- In der Datenbank liegt nur der SHA-256-Hash des Tokens (Schema private, nicht über die Schnittstelle erreichbar).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
-- Zugriffsregeln rufen Hilfsfunktionen aus private auf; dafür braucht anon Nutzungsrecht am Schema.
grant usage on schema private to anon;

-- Schlagwörter: höchstens 6, je 1 bis 24 Zeichen, klein geschrieben, ohne Leerzeichen am Rand.
create or replace function private.valid_tags(p_tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_tags), 0) <= 6
    and not exists (
      select 1 from unnest(coalesce(p_tags, '{}'::text[])) t(tag)
      where char_length(t.tag) not between 1 and 24 or t.tag <> lower(btrim(t.tag))
    )
$$;

-- ---------------------------------------------------------------------------
-- Teilnehmer
-- ---------------------------------------------------------------------------
create table public.members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 40),
  role text not null default 'member' check (role in ('member', 'moderator')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- Ende des vorigen Besuchs: Grundlage für „Neu seit meinem letzten Besuch“ (geräteübergreifend).
  seen_until timestamptz,
  -- Bis wann der Gruppenchat gelesen ist (Ungelesen-Zähler).
  chat_read_at timestamptz,
  -- Push bei jeder Chat-Nachricht (sonst nur bei Erwähnung, Antwort und Terminänderung).
  notify_chat_all boolean not null default false
);

create table private.member_tokens (
  token_hash bytea primary key,
  member_id uuid not null references public.members (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index member_tokens_member_id_idx on private.member_tokens (member_id);

create table private.secrets (
  id smallint primary key default 1 check (id = 1),
  invite_code_hash text not null,
  moderator_code_hash text not null,
  backup_token_hash text not null,
  updated_at timestamptz not null default now()
);

create table private.join_attempts (
  id bigint generated always as identity primary key,
  client_key text not null,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index join_attempts_client_recent_idx on private.join_attempts (client_key, created_at);

-- ---------------------------------------------------------------------------
-- Logo-Abstimmung und Einstellungen
-- ---------------------------------------------------------------------------
create table public.logo_candidates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  image_url text check (image_url is null or image_url ~ '^/[a-z0-9/_.-]+$'),
  image_data text check (
    image_data is null
    or (image_data ~ '^data:image/(webp|jpeg|png);base64,' and char_length(image_data) <= 900000)
  ),
  accent_color text not null check (accent_color ~ '^#[0-9a-f]{6}$'),
  created_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.members (id),
  check (image_url is not null or image_data is not null)
);
create index logo_candidates_created_by_idx on public.logo_candidates (created_by);
create index logo_candidates_deleted_by_idx on public.logo_candidates (deleted_by);

create table public.logo_votes (
  member_id uuid not null references public.members (id),
  candidate_id uuid not null references public.logo_candidates (id),
  created_at timestamptz not null default now(),
  primary key (member_id, candidate_id)
);
create index logo_votes_candidate_id_idx on public.logo_votes (candidate_id);

-- ---------------------------------------------------------------------------
-- Anhänge (Dateien liegen im privaten Bucket „anhaenge“, Zugriff über die Edge Function „anhang“)
-- ---------------------------------------------------------------------------
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.members (id),
  kind text not null check (kind in ('bild', 'pdf', 'audio')),
  mime_type text not null check (char_length(mime_type) between 3 and 100),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  file_name text not null check (char_length(btrim(file_name)) between 1 and 120),
  storage_path text not null unique,
  uploaded_at timestamptz,
  created_at timestamptz not null default now()
);
create index attachments_author_id_idx on public.attachments (author_id);

-- ---------------------------------------------------------------------------
-- Ideen-Karten und Verknüpfungen
-- ---------------------------------------------------------------------------
create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 4000),
  author_id uuid not null references public.members (id),
  -- Weiterentwicklung: diese Karte baut auf parent_id auf.
  parent_id uuid references public.ideas (id),
  tags text[] not null default '{}' check (private.valid_tags(tags)),
  -- Aus einer Chat-Nachricht entstanden (Fremdschlüssel unten, nach der Nachrichtentabelle).
  source_message_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  deleted_by uuid references public.members (id),
  check (parent_id is null or parent_id <> id)
);
create index ideas_author_id_idx on public.ideas (author_id);
create index ideas_deleted_by_idx on public.ideas (deleted_by);
create index ideas_parent_id_idx on public.ideas (parent_id);
create index ideas_source_message_id_idx on public.ideas (source_message_id);

create table public.app_settings (
  id smallint primary key default 1 check (id = 1),
  project_title text not null default 'Unser Projekt'
    check (char_length(btrim(project_title)) between 1 and 80),
  logo_results_released_at timestamptz,
  winning_logo_id uuid references public.logo_candidates (id),
  -- „Frage der Woche“: vom Moderator angeheftete Karte.
  pinned_idea_id uuid references public.ideas (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.members (id)
);
create index app_settings_winning_logo_id_idx on public.app_settings (winning_logo_id);
create index app_settings_updated_by_idx on public.app_settings (updated_by);
create index app_settings_pinned_idea_id_idx on public.app_settings (pinned_idea_id);

create table public.idea_versions (
  id bigint generated always as identity primary key,
  idea_id uuid not null references public.ideas (id),
  version integer not null,
  title text not null,
  body text not null,
  changed_by uuid references public.members (id),
  changed_at timestamptz not null default now(),
  unique (idea_id, version)
);
create index idea_versions_changed_by_idx on public.idea_versions (changed_by);

create table public.idea_positions (
  idea_id uuid primary key references public.ideas (id),
  x real not null,
  y real not null,
  updated_by uuid not null references public.members (id),
  updated_at timestamptz not null default now()
);
create index idea_positions_updated_by_idx on public.idea_positions (updated_by);

create table public.idea_links (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ideas (id),
  target_id uuid not null references public.ideas (id),
  label text check (label is null or char_length(label) <= 60),
  author_id uuid not null references public.members (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.members (id),
  check (source_id <> target_id)
);
create unique index idea_links_active_pair_idx on public.idea_links (source_id, target_id) where deleted_at is null;
create index idea_links_target_id_idx on public.idea_links (target_id);
create index idea_links_author_id_idx on public.idea_links (author_id);
create index idea_links_deleted_by_idx on public.idea_links (deleted_by);

-- ---------------------------------------------------------------------------
-- Nächster Stammtisch
-- ---------------------------------------------------------------------------
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz,
  location text not null default '' check (char_length(location) <= 120),
  status text not null default 'open' check (status in ('open', 'archived')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  previous_meeting_id uuid references public.meetings (id)
);
create unique index meetings_single_open_idx on public.meetings ((true)) where status = 'open';
create index meetings_previous_meeting_id_idx on public.meetings (previous_meeting_id);

create table public.meeting_changes (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings (id),
  version integer not null,
  changed_by uuid not null references public.members (id),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  old_starts_at timestamptz,
  new_starts_at timestamptz,
  old_location text,
  new_location text,
  changed_at timestamptz not null default now(),
  unique (meeting_id, version)
);
create index meeting_changes_changed_by_idx on public.meeting_changes (changed_by);

create table public.contributions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id),
  kind text not null check (kind in ('idee', 'anregung', 'anliegen', 'vorschlag')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  idea_id uuid references public.ideas (id),
  author_id uuid not null references public.members (id),
  tags text[] not null default '{}' check (private.valid_tags(tags)),
  status text not null default 'offen' check (status in ('offen', 'erledigt', 'uebertragen')),
  carried_from_id uuid references public.contributions (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  deleted_by uuid references public.members (id)
);
create index contributions_meeting_id_idx on public.contributions (meeting_id);
create index contributions_idea_id_idx on public.contributions (idea_id);
create index contributions_author_id_idx on public.contributions (author_id);
create index contributions_carried_from_id_idx on public.contributions (carried_from_id);
create index contributions_deleted_by_idx on public.contributions (deleted_by);

-- ---------------------------------------------------------------------------
-- Kommentare und Daumen hoch (für Karten und Beiträge)
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid references public.ideas (id),
  contribution_id uuid references public.contributions (id),
  author_id uuid not null references public.members (id),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.members (id),
  check (num_nonnulls(idea_id, contribution_id) = 1)
);
create index comments_idea_id_idx on public.comments (idea_id);
create index comments_contribution_id_idx on public.comments (contribution_id);
create index comments_author_id_idx on public.comments (author_id);
create index comments_deleted_by_idx on public.comments (deleted_by);

-- Vortrags- und Themen-Slots je Termin; die Reihenfolge legt der Moderator fest.
create table public.talk_slots (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  duration_minutes integer not null check (duration_minutes between 1 and 90),
  author_id uuid not null references public.members (id),
  position integer,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.members (id)
);
create index talk_slots_meeting_id_idx on public.talk_slots (meeting_id);
create index talk_slots_author_id_idx on public.talk_slots (author_id);
create index talk_slots_deleted_by_idx on public.talk_slots (deleted_by);

-- Zurücknehmen eines Daumens setzt active = false; die Zeile bleibt erhalten.
create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  idea_id uuid references public.ideas (id),
  contribution_id uuid references public.contributions (id),
  slot_id uuid references public.talk_slots (id),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  check (num_nonnulls(idea_id, contribution_id, slot_id) = 1)
);
create unique index reactions_member_idea_idx on public.reactions (member_id, idea_id) where idea_id is not null;
create unique index reactions_member_contribution_idx on public.reactions (member_id, contribution_id)
  where contribution_id is not null;
create unique index reactions_member_slot_idx on public.reactions (member_id, slot_id) where slot_id is not null;
create index reactions_idea_id_idx on public.reactions (idea_id);
create index reactions_contribution_id_idx on public.reactions (contribution_id);
create index reactions_slot_id_idx on public.reactions (slot_id);

-- ---------------------------------------------------------------------------
-- Messenger: Gruppenchat (ohne Bezug) und Fäden an Karten und Beiträgen.
-- Löschen nur weich, Bearbeiten mit Historie, nichts wird automatisch gelöscht.
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid references public.ideas (id),
  contribution_id uuid references public.contributions (id),
  author_id uuid not null references public.members (id),
  body text not null default '' check (char_length(body) <= 4000),
  reply_to_id uuid references public.messages (id),
  mentions uuid[] not null default '{}' check (cardinality(mentions) <= 40),
  attachment_id uuid references public.attachments (id),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  version integer not null default 1,
  deleted_at timestamptz,
  deleted_by uuid references public.members (id),
  check (num_nonnulls(idea_id, contribution_id) <= 1),
  check (char_length(btrim(body)) > 0 or attachment_id is not null)
);
create index messages_created_at_idx on public.messages (created_at);
create index messages_idea_id_idx on public.messages (idea_id);
create index messages_contribution_id_idx on public.messages (contribution_id);
create index messages_author_id_idx on public.messages (author_id);
create index messages_reply_to_id_idx on public.messages (reply_to_id);
create index messages_attachment_id_idx on public.messages (attachment_id);
create index messages_deleted_by_idx on public.messages (deleted_by);

alter table public.ideas
  add constraint ideas_source_message_id_fkey foreign key (source_message_id) references public.messages (id)
  deferrable initially immediate;

create table public.message_versions (
  id bigint generated always as identity primary key,
  message_id uuid not null references public.messages (id),
  version integer not null,
  body text not null,
  changed_at timestamptz not null default now(),
  unique (message_id, version)
);

create table public.message_reactions (
  message_id uuid not null references public.messages (id),
  member_id uuid not null references public.members (id),
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '🤔', '🎉', '🍻')),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (message_id, member_id, emoji)
);
create index message_reactions_member_id_idx on public.message_reactions (member_id);

-- Linkvorschau: Ergebnis der Edge Function „linkvorschau“, je Adresse einmal gespeichert.
create table public.link_previews (
  url text primary key check (url ~ '^https?://' and char_length(url) <= 2000),
  title text check (title is null or char_length(title) <= 300),
  description text check (description is null or char_length(description) <= 600),
  image_url text check (image_url is null or (image_url ~ '^https?://' and char_length(image_url) <= 2000)),
  site_name text check (site_name is null or char_length(site_name) <= 120),
  status text not null default 'ok' check (status in ('ok', 'fehler')),
  fetched_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Push-Benachrichtigungen (nicht über die Schnittstelle lesbar)
-- ---------------------------------------------------------------------------
create table private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  disabled_at timestamptz
);
create index push_subscriptions_member_id_idx on private.push_subscriptions (member_id);

create table private.push_outbox (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members (id),
  title text not null,
  body text not null,
  url text not null,
  tag text not null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts integer not null default 0,
  last_error text
);
create index push_outbox_pending_idx on private.push_outbox (created_at) where sent_at is null;
create index push_outbox_member_id_idx on private.push_outbox (member_id);

-- Adresse der Edge Functions für Selbstaufrufe aus der Datenbank (pg_net); setzt Daniel einmalig.
create table private.runtime_config (
  id smallint primary key default 1 check (id = 1),
  functions_url text not null check (functions_url ~ '^https?://'),
  publishable_key text not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Rechte: zuerst alles entziehen, dann gezielt freigeben.
-- Schreibende Rechte nur auf den Spalten, die Teilnehmer setzen dürfen;
-- welche Zeilen, regeln die Zugriffsregeln, welche Übergänge, regeln die Auslöser.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated, public;

grant select on
  public.members, public.app_settings, public.logo_candidates, public.logo_votes,
  public.ideas, public.idea_versions, public.idea_positions, public.idea_links,
  public.meetings, public.meeting_changes, public.contributions, public.comments, public.reactions,
  public.talk_slots, public.messages, public.message_versions, public.message_reactions,
  public.attachments, public.link_previews
to anon;

grant update (display_name, last_seen_at, seen_until, chat_read_at, notify_chat_all) on public.members to anon;
grant update (project_title, pinned_idea_id, updated_at, updated_by) on public.app_settings to anon;
grant insert (id, name, image_data, accent_color, created_by) on public.logo_candidates to anon;
grant update (name, deleted_at, deleted_by) on public.logo_candidates to anon;
grant insert (id, title, body, author_id, parent_id, tags, source_message_id) on public.ideas to anon;
grant update (title, body, tags, deleted_at, deleted_by) on public.ideas to anon;
grant insert (id, meeting_id, title, duration_minutes, author_id) on public.talk_slots to anon;
grant update (position, deleted_at, deleted_by) on public.talk_slots to anon;
grant insert (id, idea_id, contribution_id, author_id, body, reply_to_id, mentions, attachment_id) on public.messages to anon;
grant update (body, mentions, deleted_at, deleted_by) on public.messages to anon;
grant insert (message_id, member_id, emoji, active) on public.message_reactions to anon;
grant update (active, updated_at) on public.message_reactions to anon;
grant insert (id, author_id, kind, mime_type, size_bytes, file_name, storage_path) on public.attachments to anon;
grant insert (idea_id, x, y, updated_by) on public.idea_positions to anon;
grant update (x, y, updated_by, updated_at) on public.idea_positions to anon;
grant insert (id, source_id, target_id, label, author_id) on public.idea_links to anon;
grant update (label, deleted_at, deleted_by) on public.idea_links to anon;
grant update (starts_at, location, version) on public.meetings to anon;
grant insert (meeting_id, version, changed_by, reason, old_starts_at, new_starts_at, old_location, new_location)
  on public.meeting_changes to anon;
grant insert (id, meeting_id, kind, title, body, idea_id, author_id, tags) on public.contributions to anon;
grant update (kind, title, body, idea_id, tags, status, deleted_at, deleted_by) on public.contributions to anon;
grant insert (id, idea_id, contribution_id, author_id, body) on public.comments to anon;
grant update (deleted_at, deleted_by) on public.comments to anon;
grant insert (member_id, idea_id, contribution_id, slot_id, active) on public.reactions to anon;
grant update (active, updated_at) on public.reactions to anon;
grant execute on function private.valid_tags(text[]) to anon, service_role;

alter table public.members enable row level security;
alter table public.app_settings enable row level security;
alter table public.logo_candidates enable row level security;
alter table public.logo_votes enable row level security;
alter table public.ideas enable row level security;
alter table public.idea_versions enable row level security;
alter table public.idea_positions enable row level security;
alter table public.idea_links enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_changes enable row level security;
alter table public.contributions enable row level security;
alter table public.comments enable row level security;
alter table public.reactions enable row level security;
alter table public.talk_slots enable row level security;
alter table public.messages enable row level security;
alter table public.message_versions enable row level security;
alter table public.message_reactions enable row level security;
alter table public.attachments enable row level security;
alter table public.link_previews enable row level security;
alter table private.push_subscriptions enable row level security;
alter table private.push_outbox enable row level security;
alter table private.runtime_config enable row level security;
alter table private.member_tokens enable row level security;
alter table private.secrets enable row level security;
alter table private.join_attempts enable row level security;
