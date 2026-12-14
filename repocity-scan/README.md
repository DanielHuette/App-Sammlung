# RepoCity Scan

Scanner-App für Android, gebaut mit Flutter. Sie fotografiert Belege und Dokumente, erkennt die Ränder, zieht die Seite gerade, verbessert Kontrast und Lesbarkeit und macht daraus ein PDF in passender Größe für E-Mail, WhatsApp oder Drive. Alles passiert auf dem Gerät; die App hat keine Internet-Berechtigung.

**Herunterladen:** [scannerapp.repocity.io](https://scannerapp.repocity.io)

## Aufbau

| Ordner | Aufgabe |
|---|---|
| `lib/scan/` | Ecken erkennen, Seite entzerren, Bild aufbereiten |
| `lib/export/` | PDF erzeugen, Größe passend zur gewählten Qualitätsstufe |
| `lib/storage/` | Ablage „Meine PDFs“ auf dem Gerät |
| `lib/screens/` | Startseite, Zuschneiden, Dokument, Teilen |
| `lib/ui/` | Gestaltung, Wasser-Szene des Startbildschirms (Shader in `shaders/`) |
| `test/` | Tests für Erkennung, PDF-Größen und Bildschirme |

## Bauen und testen

```bash
flutter test
flutter build apk --release --target-platform android-arm64
```

Ohne eigene `android/key.properties` wird die Release-Fassung mit dem Testschlüssel signiert.
