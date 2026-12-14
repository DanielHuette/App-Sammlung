-- Startdaten: Einstellungen, Startkandidat der Logo-Abstimmung, erster offener Termin.
-- Die Zugangscodes setzt Daniel einmalig im SQL-Editor (siehe README, Abschnitt Einrichtung).

insert into public.app_settings (id, project_title) values (1, 'Unser Projekt')
on conflict (id) do nothing;

-- Akzentfarbe mit src/lib/color.ts aus public/logos/hologramm.webp berechnet.
insert into public.logo_candidates (id, name, image_url, accent_color)
values ('6b0f3c2e-5d1a-4c47-9a35-0d1c7a3e9b01', 'Hologramm am Stammtisch', '/logos/hologramm.webp', '#98623b')
on conflict (id) do nothing;

insert into public.meetings (location)
select ''
where not exists (select 1 from public.meetings where status = 'open');
