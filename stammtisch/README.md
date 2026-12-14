# KI-Stammtisch Münster

Gemeinsame App für einen KI-Stammtisch mit rund 20 Leuten. Man sammelt Gedanken als Karten, verknüpft sie, bereitet den nächsten Treff vor und schreibt sich im Chat. Die App lässt sich auf Android und iPhone wie eine normale App auf den Startbildschirm legen und läuft auf Deutsch und Englisch.

**Ausprobieren:** [stammtisch.repocity.io](https://stammtisch.repocity.io)

## Was die App kann

| Bereich | Was geht |
|---|---|
| Beitritt | Mit Einladungscode und Namen, ohne Konto. Der Moderator hat einen eigenen Code. Auf der Startseite dreht sich ein „AI“-Hologramm vor einem Kaminfeuer. |
| Ideen als Karten | Karten mit Schlagwörtern, beschriftete Verknüpfungen, Netz- und Listenansicht, Filter, Daumen, ein Gespräch an jeder Karte, Versionsverlauf. Aus jeder Karte lässt sich eine Folgekarte abzweigen; der Stammbaum zeigt, worauf sie aufbaut. |
| Dokument-Karten | PDF, Bild oder Textdatei (auch Markdown) hochladen und als eigene Karte ins Netz legen. Die Karte zeigt eine Vorschau: die erste PDF-Seite, das Bild oder den Textanfang. |
| Frage der Woche | Der Moderator heftet eine Karte oben an. |
| Gruppenchat | Ein Chat für alle und ein eigener Faden an jeder Karte und jedem Beitrag. Text, Sprachnachrichten, Bilder und PDF bis 10 MB, Antworten, Reaktionen, @Erwähnungen mit Vorschlagsliste, Linkvorschau, „Daraus eine Karte machen“. Bearbeiten mit Verlauf, Löschen nur in den Papierkorb. |
| Termine und Vortragsplätze | Nächster Termin (jeder darf ihn ändern, mit Begründung und sichtbarem Verlauf). Beiträge als Idee, Anregung, Anliegen oder Vorschlag. Vortragsplätze mit Titel und Dauer; der Moderator legt die Reihenfolge fest, die Uhrzeiten rechnet die App aus. |
| Archiv und Protokoll | Nach dem Treff wird archiviert, offene Beiträge rutschen in den nächsten Termin. Das Protokoll entsteht von selbst und lässt sich als Seite, PDF und Markdown holen. |
| Neu seit dem letzten Besuch | Neue und geänderte Karten, Beiträge und Nachrichten sind markiert, Zähler an den Bereichen. |
| Benachrichtigungen | Push aufs Handy bei @Erwähnung, Antwort, Weiterentwicklung der eigenen Karte, neuem Termin und Terminänderung; auf Wunsch bei jeder Chat-Nachricht. |
| Deutsch und Englisch | Umschalter auf der Startseite. Auch die Fehlermeldungen des Servers kommen übersetzt an. |
| Sonst noch | Logo-Abstimmung beim ersten Start, Export von Ideennetz und Chat (JSON, Markdown, Bild), Papierkorb, Arbeiten ohne Netz mit Warteschlange, tägliche Sicherung, Hintergrundklang (Café, Musik, Kamin), kurze Erklärung beim ersten Öffnen. |

## Aufbau

Die Oberfläche ist mit **Svelte 5** und **TypeScript** geschrieben und wird mit **Vite** gebaut. Daten, Dateien, Live-Aktualisierung und Hintergrundaufgaben laufen über ein **selbst betriebenes Supabase** auf dem eigenen Server (Postgres, Speicher, Realtime, Edge Functions).

```
src/                     Oberfläche
  components/            ideas, meeting, chat, more, shared, stage, hilfe
  lib/                   Zustand, Warteschlange, Regeln (Rechte, Abstimmung, Übertrag, Erwähnungen,
                         Protokoll, Export, Stammbaum), Push, Anhänge, Dokument-Vorschau, Sprachen
  lib/texte/             Wörterbücher Deutsch und Englisch
public/                  Bühnenbilder, Video, Symbole, Klänge, push-sw.js
supabase/migrations/     Datenbank: Tabellen, Zugriffsregeln, Logik, Startdaten, Gespräche, Betrieb, Dokumente
supabase/functions/      Edge Functions: push, backup, linkvorschau, anhang
scripts/lokal/           Lokale Nachbildung des Servers für die Prüfungen
scripts/pruefung/        Rechteprüfung, Datenbankprüfung, Browserprüfung
scripts/vapid-schluessel.mjs   Schlüsselpaar für Push erzeugen
tests/                   Vitest
```

**Anmeldung ohne Konten:** Wer beitritt, bekommt ein zufälliges Token, das nur im Browser liegt. Die Datenbank kennt nur seinen Hash. Jede Anfrage schickt das Token mit, und die Zugriffsregeln der Datenbank entscheiden, was erlaubt ist.

**Live:** Änderungen meldet die Datenbank über Realtime (nur welche Zeile, nicht der Inhalt). Fehlt die Verbindung, lädt die App alle 20 Sekunden nach.

**Hintergrundaufgaben:** `pg_cron` stößt die Edge Functions an: Sicherung täglich, liegengebliebene Benachrichtigungen alle 10 Minuten. Vergangene Termine archiviert die Datenbank stündlich selbst.

## Starten

Voraussetzung: Node 22 und ein laufendes Supabase.

1. Die Migrationen aus `supabase/migrations/` der Reihe nach in die Datenbank einspielen.
2. Zugangscodes setzen (Einladungscode mindestens 6, Moderator-Code mindestens 10, Sicherungs-Token mindestens 32 Zeichen):
   ```sql
   select private.configure_codes('EINLADUNGSCODE', 'MODERATORCODE', '<zufällige 32+ Zeichen>');
   ```
3. Adresse der Edge Functions für die Hintergrundaufgaben eintragen:
   ```sql
   select private.configure_runtime('https://<eigene-adresse>/functions/v1', '<oeffentlicher-anon-schluessel>');
   ```
4. Edge Functions aus `supabase/functions/` bereitstellen. Für Push ein Schlüsselpaar erzeugen (`node scripts/vapid-schluessel.mjs`) und `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` und `VAPID_SUBJECT` als Secrets der Functions setzen. Der private Schlüssel gehört nur dorthin.
5. `.env` nach Vorlage `.env.example` anlegen, dann:
   ```bash
   npm ci
   npm run dev      # Entwicklung
   npm run build    # fertige App in dist/
   ```

`dist/` kann jeder Webserver ausliefern. Die App nutzt nur relative Pfade und läuft deshalb unter jeder Adresse.

## Tests

| Befehl | Was geprüft wird | Ergebnis |
|---|---|---|
| `npm run check` | Typprüfung, Warnungen zählen als Fehler | 5344 Dateien, 0 Fehler, 0 Warnungen |
| `npm test` | Regeln, Rechte, Warteschlange, Protokoll, Export, Sprachen, Dokument-Vorschau | 124 von 124 Tests in 14 Dateien |
| `npm run pruefung:rechte` | Zugriffsregeln aus Sicht eines Angreifers gegen die lokale Datenbank | 117 von 117 |
| `npm run pruefung:datenbank` | Push-Empfänger, Sicherung und Wiederherstellung | 24 von 24 |
| `npm run build` | Bau der App | erfolgreich |

Die beiden Prüfungen gegen die Datenbank brauchen eine frische lokale Datenbank mit allen Migrationen (`npm run lokal:db`, Postgres) und die Nachbildung der Schnittstelle (`npm run lokal:api`). Für die Edge Functions (`npm run lokal:funktionen`) wird Deno gebraucht, für die Browserprüfung (`npm run pruefung`) Playwright.

## Grenzen

- Push auf dem iPhone geht erst, wenn die App auf dem Home-Bildschirm liegt, und ab iOS 16.4.
- Sprachnachrichten: Chrome nimmt WebM auf, Safari MP4. Ältere Safari-Versionen spielen WebM nicht ab.
- Linkvorschau: Seiten, die Abrufe von Servern sperren oder Inhalte erst per JavaScript laden, liefern keine Vorschau.
- Ein Token gilt für ein Gerät. Wer den Browserspeicher löscht, tritt neu bei.
