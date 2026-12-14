alter table public.attachments drop constraint if exists attachments_kind_check;
alter table public.attachments
  add constraint attachments_kind_check check (kind in ('bild', 'pdf', 'audio', 'text')),
  add constraint attachments_text_mime_check check (kind <> 'text' or mime_type in ('text/plain', 'text/markdown'));

alter table public.ideas
  add column kind text not null default 'text',
  add column attachment_id uuid references public.attachments (id),
  add column preview_text text,
  add column preview_image_data text;

alter table public.ideas
  add constraint ideas_kind_check check (kind in ('text', 'dokument')),
  add constraint ideas_preview_text_check check (preview_text is null or char_length(preview_text) between 1 and 600),
  add constraint ideas_preview_image_data_check check (
    preview_image_data is null
    or (preview_image_data ~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$' and char_length(preview_image_data) <= 300000)
  ),
  add constraint ideas_document_check check (
    (kind = 'text' and attachment_id is null and preview_text is null and preview_image_data is null)
    or (kind = 'dokument' and attachment_id is not null and body = '')
  );

create unique index ideas_attachment_id_idx on public.ideas (attachment_id) where attachment_id is not null;

create or replace function private.attachment_has_idea(p_attachment_id uuid, p_idea_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ideas i
    where i.attachment_id = p_attachment_id and i.id is distinct from p_idea_id
  )
$$;

create or replace function private.guard_ideas_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.kind := coalesce(new.kind, 'text');
  if current_user not in ('anon', 'authenticated') or new.kind <> 'dokument' then
    return new;
  end if;
  if new.attachment_id is null or not exists (
    select 1 from public.attachments a
    where a.id = new.attachment_id
      and a.author_id = private.current_member_id()
      and a.uploaded_at is not null
      and a.kind in ('pdf', 'bild', 'text')
  ) then
    raise exception using errcode = '42501', message = 'Nur eigene, fertig hochgeladene Dateien werden zur Karte.';
  end if;
  if private.attachment_has_idea(new.attachment_id, new.id) then
    raise exception using errcode = 'P0001', message = 'Zu dieser Datei gibt es schon eine Karte.';
  end if;
  return new;
end;
$$;

create trigger ideas_guard_insert before insert on public.ideas
  for each row execute function private.guard_ideas_insert();

create or replace function private.guard_ideas_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.kind, new.attachment_id, new.preview_text, new.preview_image_data)
     is distinct from (old.kind, old.attachment_id, old.preview_text, old.preview_image_data) then
    raise exception using errcode = 'P0001', message = 'Datei und Vorschau einer Karte lassen sich nicht ändern.';
  end if;
  if old.kind = 'dokument' and new.body is distinct from old.body then
    raise exception using errcode = 'P0001', message = 'Der Inhalt einer Dokument-Karte lässt sich nicht ändern. Titel und Schlagwörter schon.';
  end if;
  return new;
end;
$$;

create trigger ideas_guard_document before update on public.ideas
  for each row execute function private.guard_ideas_document();

create or replace function public.create_document_idea(
  p_id uuid, p_title text, p_attachment_id uuid, p_preview_text text default null,
  p_preview_image_data text default null, p_x real default null, p_y real default null, p_tags text[] default '{}'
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
  begin
    insert into public.ideas (id, title, body, author_id, tags, kind, attachment_id, preview_text, preview_image_data)
    values (p_id, private.clean_text(p_title), '', v_me, private.clean_tags(p_tags), 'dokument', p_attachment_id,
            nullif(p_preview_text, ''), nullif(p_preview_image_data, ''))
    on conflict (id) do nothing;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'Zu dieser Datei gibt es schon eine Karte.';
  end;
  if p_x is not null and p_y is not null then
    insert into public.idea_positions (idea_id, x, y, updated_by)
    values (p_id, p_x, p_y, v_me)
    on conflict (idea_id) do nothing;
  end if;
  select * into v_row from public.ideas where id = p_id;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row) - 'preview_image_data');
end;
$$;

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
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current) - 'preview_image_data');
  end if;
  update public.ideas
  set title = private.clean_text(p_title), body = private.clean_text(p_body),
      tags = case when p_tags is null then tags else private.clean_tags(p_tags) end
  where id = p_id and version = p_expected_version
  returning * into v_row;
  if not found then
    select * into v_current from public.ideas where id = p_id;
    return jsonb_build_object('status', 'conflict', 'row', to_jsonb(v_current) - 'preview_image_data');
  end if;
  return jsonb_build_object('status', 'ok', 'row', to_jsonb(v_row) - 'preview_image_data');
end;
$$;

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
      update public.ideas set deleted_at = now() where id = p_id and deleted_at is null
      returning to_jsonb(ideas.*) - 'preview_image_data' into v_row;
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
      update public.ideas set deleted_at = null where id = p_id and deleted_at is not null
      returning to_jsonb(ideas.*) - 'preview_image_data' into v_row;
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

grant insert (kind, attachment_id, preview_text, preview_image_data) on public.ideas to anon;

revoke execute on function
  private.attachment_has_idea(uuid, uuid),
  private.guard_ideas_insert(),
  private.guard_ideas_document()
from public, anon, authenticated;
grant execute on function private.attachment_has_idea(uuid, uuid) to anon;

revoke execute on function public.create_document_idea(uuid, text, uuid, text, text, real, real, text[])
from public, anon, authenticated;
grant execute on function public.create_document_idea(uuid, text, uuid, text, text, real, real, text[]) to anon;

do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  update storage.buckets b
  set allowed_mime_types = b.allowed_mime_types
    || array(select m from unnest(array['text/plain', 'text/markdown']) m where not m = any (b.allowed_mime_types))
  where b.id = 'anhaenge' and b.allowed_mime_types is not null;
end;
$$;
