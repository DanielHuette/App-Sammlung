-- Identität aus der Kopfzeile und Zeilen-Zugriffsregeln.

create or replace function private.request_header(p_name text)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('request.headers', true), '')::json ->> p_name
$$;

create or replace function private.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.member_id
  from private.member_tokens t
  where t.token_hash = extensions.digest(coalesce(private.request_header('x-stammtisch-token'), ''), 'sha256')
    and t.revoked_at is null
$$;

create or replace function private.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_member_id() is not null
$$;

create or replace function private.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.id = private.current_member_id() and m.role = 'moderator'
  )
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.request_header(text) to anon;
grant execute on function private.current_member_id() to anon;
grant execute on function private.is_member() to anon;
grant execute on function private.is_moderator() to anon;

-- ---------------------------------------------------------------------------
-- Zugriffsregeln. Alle gelten nur für die Rolle anon (Zugriff über die Schnittstelle).
-- Funktionsaufrufe stehen in (select ...), damit Postgres sie einmal je Abfrage auswertet.
-- ---------------------------------------------------------------------------

create policy members_select on public.members for select to anon
  using ((select private.is_member()));
create policy members_update_self on public.members for update to anon
  using (id = (select private.current_member_id()))
  with check (id = (select private.current_member_id()));

create policy app_settings_select on public.app_settings for select to anon
  using ((select private.is_member()));
create policy app_settings_update_moderator on public.app_settings for update to anon
  using ((select private.is_moderator()))
  with check ((select private.is_moderator()));

create policy logo_candidates_select on public.logo_candidates for select to anon
  using ((select private.is_member()) and (deleted_at is null or (select private.is_moderator())));
create policy logo_candidates_insert_moderator on public.logo_candidates for insert to anon
  with check ((select private.is_moderator()) and created_by = (select private.current_member_id()));
create policy logo_candidates_update_moderator on public.logo_candidates for update to anon
  using ((select private.is_moderator()))
  with check ((select private.is_moderator()));

-- Stimmen sieht jeder nur selbst; die Auszählung läuft über logo_results().
create policy logo_votes_select_own on public.logo_votes for select to anon
  using (member_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy ideas_select on public.ideas for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy ideas_insert_own on public.ideas for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy ideas_update_author_or_moderator on public.ideas for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy idea_versions_select on public.idea_versions for select to anon
  using ((select private.is_member()));

create policy idea_positions_select on public.idea_positions for select to anon
  using ((select private.is_member()));
create policy idea_positions_insert on public.idea_positions for insert to anon
  with check (updated_by = (select private.current_member_id()));
create policy idea_positions_update on public.idea_positions for update to anon
  using ((select private.is_member()))
  with check (updated_by = (select private.current_member_id()));

create policy idea_links_select on public.idea_links for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy idea_links_insert_own on public.idea_links for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy idea_links_update_author_or_moderator on public.idea_links for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy meetings_select on public.meetings for select to anon
  using ((select private.is_member()));
create policy meetings_update_open on public.meetings for update to anon
  using ((select private.is_member()) and status = 'open')
  with check ((select private.is_member()) and status = 'open');

create policy meeting_changes_select on public.meeting_changes for select to anon
  using ((select private.is_member()));
create policy meeting_changes_insert_own on public.meeting_changes for insert to anon
  with check (changed_by = (select private.current_member_id()));

create policy contributions_select on public.contributions for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy contributions_insert_own on public.contributions for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy contributions_update_author_or_moderator on public.contributions for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy comments_select on public.comments for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy comments_insert_own on public.comments for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy comments_update_author_or_moderator on public.comments for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy reactions_select on public.reactions for select to anon
  using ((select private.is_member()));
create policy reactions_insert_own on public.reactions for insert to anon
  with check (member_id = (select private.current_member_id()));
create policy reactions_update_own on public.reactions for update to anon
  using (member_id = (select private.current_member_id()))
  with check (member_id = (select private.current_member_id()));

create policy talk_slots_select on public.talk_slots for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy talk_slots_insert_own on public.talk_slots for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy talk_slots_update_author_or_moderator on public.talk_slots for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy messages_select on public.messages for select to anon
  using (
    (select private.is_member())
    and (deleted_at is null or author_id = (select private.current_member_id()) or (select private.is_moderator()))
  );
create policy messages_insert_own on public.messages for insert to anon
  with check (author_id = (select private.current_member_id()) and deleted_at is null);
create policy messages_update_author_or_moderator on public.messages for update to anon
  using (author_id = (select private.current_member_id()) or (select private.is_moderator()))
  with check (author_id = (select private.current_member_id()) or (select private.is_moderator()));

create policy message_versions_select on public.message_versions for select to anon
  using ((select private.is_member()));

create policy message_reactions_select on public.message_reactions for select to anon
  using ((select private.is_member()));
create policy message_reactions_insert_own on public.message_reactions for insert to anon
  with check (member_id = (select private.current_member_id()));
create policy message_reactions_update_own on public.message_reactions for update to anon
  using (member_id = (select private.current_member_id()))
  with check (member_id = (select private.current_member_id()));

create policy attachments_select on public.attachments for select to anon
  using ((select private.is_member()));
create policy attachments_insert_own on public.attachments for insert to anon
  with check (author_id = (select private.current_member_id()));

create policy link_previews_select on public.link_previews for select to anon
  using ((select private.is_member()));
