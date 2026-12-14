-- Betrieb: Speicher-Buckets, zeitgesteuerte Aufgaben (pg_cron) und Selbstaufrufe
-- der Edge Functions (pg_net). Jeder Schritt prüft, ob die Erweiterung oder das Schema vorhanden ist,
-- damit dieselbe Migration auch in der lokalen Prüfumgebung (scripts/lokal) durchläuft.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

-- Einmalige Einrichtung durch Daniel im SQL-Editor, z. B.:
--   select private.configure_runtime('https://<eigene-adresse>/functions/v1', 'sb_publishable_...');
create or replace function private.configure_runtime(p_functions_url text, p_publishable_key text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into private.runtime_config (id, functions_url, publishable_key)
  values (1, rtrim(p_functions_url, '/'), p_publishable_key)
  on conflict (id) do update
  set functions_url = excluded.functions_url, publishable_key = excluded.publishable_key, updated_at = now();
end;
$$;

revoke execute on function private.configure_runtime(text, text) from public, anon, authenticated;

-- Buckets: „app“ öffentlich (statische Dateien), „anhaenge“ und „backup“ privat (nur über Edge Functions).
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values
    ('app', 'app', true, 52428800, null),
    ('anhaenge', 'anhaenge', false, 10485760, array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf',
      'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac', 'audio/x-m4a'
    ]),
    ('backup', 'backup', false, 52428800, array['application/json'])
  on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
end;
$$;

-- Zeitgesteuerte Aufgaben. cron.schedule mit gleichem Namen ersetzt einen vorhandenen Eintrag.
--   Sicherung:    täglich 03:27 UTC JSON-Export aller Tabellen in den Bucket „backup“
--   Termine:      stündlich vergangene Termine archivieren und offene Beiträge übertragen
--   Push:         alle 10 Minuten liegengebliebene Benachrichtigungen erneut anstoßen
do $$
begin
  if to_regnamespace('cron') is null then
    return;
  end if;
  perform cron.schedule('stammtisch-sicherung', '27 3 * * *', $job$select private.kick_function('backup')$job$);
  perform cron.schedule('stammtisch-termine', '7 * * * *', $job$select private.ensure_meeting_internal()$job$);
  perform cron.schedule(
    'stammtisch-push-nachholen', '*/10 * * * *',
    $job$select private.kick_function('push')
         where exists (select 1 from private.push_outbox o where o.sent_at is null and o.attempts < 5)$job$
  );
end;
$$;
