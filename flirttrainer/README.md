# Flirttrainer

Übungs-App für Handy und Rechner. Zwei Wege in der Reihenfolge, wie es im Leben passiert: vom ersten Blick bis zum Abend danach, und vom ersten Chat bis zum Treffen. Jede Stufe hat Gesprächsmuster mit Beispielen, einen Schnelldrill auf Zeit und ein Rollenspiel mit einer KI-Gesprächspartnerin, die Rückmeldung gibt.

**Ausprobieren:** [flirttrainer.repocity.io](https://flirttrainer.repocity.io)

## Aufbau

| Datei | Aufgabe |
|---|---|
| `web/index.html` | Die ganze App in einer Seite: Muster, Drill, Rollenspiel, Fortschritt im Browser, installierbar (Web-App-Manifest, Service Worker) |
| `server.py` | Kleiner Server ohne Zusatzpakete: liefert die Seite aus und leitet die Anfragen der KI-Gesprächspartnerin an Claude Haiku weiter |

## Zwei Betriebsarten

- **Öffentliche Demo** (ohne `FLIRT_PASSWORT`): keine Anmeldung, der Fortschritt bleibt im Browser. Höchstens 20 KI-Nachrichten je Besucher und Tag, dazu eine Kostengrenze je Tag und je Monat für alle zusammen.
- **Privat** (mit `FLIRT_PASSWORT`): Anmeldung mit Passwort, der Fortschritt wird auf dem Server gespeichert und auf allen Geräten abgeglichen, Kostengrenze je Monat.

## Starten

```bash
ANTHROPIC_API_KEY=... FLIRT_WEB=web FLIRT_DATEN=daten python3 server.py
```

| Variable | Standard | Bedeutung |
|---|---|---|
| `FLIRT_PASSWORT` | leer | gesetzt: private Fassung mit Anmeldung; leer: öffentliche Demo |
| `FLIRT_MODELL` | `claude-haiku-5-5` | Sprachmodell der Gesprächspartnerin |
| `FLIRT_MONATSLIMIT_USD` | `5` | Kostengrenze je Monat |
| `FLIRT_TAGESLIMIT_USD` | `1` | Kostengrenze je Tag (nur Demo) |
| `FLIRT_NACHRICHTEN_PRO_TAG` | `20` | KI-Nachrichten je Besucher und Tag (nur Demo) |
