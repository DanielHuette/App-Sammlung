-- Nachbildung der Supabase-Grundausstattung für lokale Tests (nicht für Supabase bestimmt).
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password 'lokal';
grant anon, authenticated, service_role to authenticator;
create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create schema realtime;
create table realtime.local_messages (
  id bigint generated always as identity primary key,
  payload jsonb, event text, topic text, private boolean, created_at timestamptz default now()
);
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language sql as $$
  insert into realtime.local_messages (payload, event, topic, private) values (payload, event, topic, private)
$$;
