# Triominos-Zähler

Eine kleine, responsive Web-App (PWA) zum Zählen der Punkte beim Triominos. Für 2 bis 5 Spieler, auf Handy, Tablet und Desktop. Nach dem ersten Laden funktioniert sie auch offline und lässt sich auf dem Startbildschirm installieren.

## Funktionen

- **2 bis 5 Spieler**, optional mit eigenen Namen (max. 20 Zeichen)
- **Zielpunktzahl** wählbar: 100, 150, 200, 250, 300, 400 oder ohne Ziel
- **Runde eintragen** in drei Schritten: Gewinner antippen, Restpunkte der anderen eingeben (per Tippen, +1/+5/+10 oder direkt), Ergebnis prüfen und speichern
- **Steine pro Spieler erfassen**: Statt einer Summe jeden Stein einzeln antippen (Augensumme 0 bis 18). Die Steine lassen sich einzeln wieder entfernen. Die Summe ergibt die Restpunkte
- **Option „Eigene Restpunkte abziehen“**: Jeder andere Spieler verliert seine eigenen Restpunkte. Der Gewinner erhält trotzdem die Summe
- **Fortschrittsanzeige** bis zum Ziel, Platzierungen und Führungsmarkierung
- **Rundenverlauf** mit allen Punkteänderungen
- **Letzte Runde rückgängig** (mit Bestätigung)
- **Automatisches Speichern** im Browser: Ein laufendes Spiel bleibt nach dem Neuladen erhalten
- **Sieger-Anzeige**, sobald ein Spieler das Ziel erreicht und allein an der Spitze steht
- Hell und dunkel (folgt der Systemeinstellung), große Schaltflächen, Dialoge als Bottom-Sheet auf dem Handy

## Punkteregel

- Der Gewinner erhält die Summe der Restpunkte aller anderen Spieler.
- Mit der Option „Eigene Restpunkte abziehen“ verliert jeder andere Spieler seine eigenen Restpunkte. Der Gewinner verliert nie Punkte.
- Gewonnen hat, wer zuerst das Ziel erreicht und allein an der Spitze steht. Bei Gleichstand an der Spitze wird weitergespielt.

Das offizielle Spielende liegt bei 400 Punkten. Das ist das Standardziel. Es lässt sich in den Einstellungen ändern.

## Starten

Die App besteht aus statischen Dateien ohne Build-Schritt.

```bash
npm start            # startet einen lokalen Server auf http://localhost:8080
```

oder direkt mit beliebigem Webserver, z. B. `python3 -m http.server 8080`.

### Auf dem Handy installieren

Die Installation als App und der Offline-Betrieb (Service Worker) brauchen einen **sicheren Kontext**: HTTPS oder `localhost`. Ein Zugriff per unverschlüsseltem `http://<IP>` im lokalen Netz funktioniert zum Ausprobieren, aber ohne Offline-Betrieb und ohne Installation.

- **iPhone/iPad (Safari):** Teilen → „Zum Home-Bildschirm“
- **Android (Chrome):** Menü → „App installieren“

## Tests

Die Spiellogik liegt in `js/scoring.js` und hat keine Abhängigkeit zur Oberfläche. Tests laufen mit dem eingebauten Test-Runner von Node.js (≥ 18):

```bash
npm test
```

## Dateien

| Datei | Zweck |
| --- | --- |
| `index.html` | Oberfläche (Einstellungen, Spielstand, Dialoge) |
| `css/style.css` | Layout, Farben, Responsive-Regeln, Dark Mode |
| `js/scoring.js` | Reine Spiellogik: Punkte, Gewinner, Rangliste |
| `js/app.js` | Verbindung von Oberfläche und Logik, Speichern im `localStorage` |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `manifest.webmanifest` | Installations-Metadaten (Name, Icons, Farben) |
| `icons/` | App-Icons (SVG und PNG) |
| `test/scoring.test.js` | Tests für die Spiellogik |

## Hinweise zur Pflege

- Nach Änderungen an den App-Dateien in `sw.js` die Konstante `CACHE` erhöhen (z. B. `triominos-zaehler-v2`). So werden alte Caches auf den Geräten entfernt.
- Die Spieldaten liegen nur im Browser des jeweiligen Geräts (`localStorage`, Schlüssel `triominos-zaehler:v1`). Es gibt keinen Server und keine Synchronisation zwischen Geräten.
