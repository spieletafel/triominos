# Triominos-Zähler

Eine responsive Web-App (PWA) zum Zählen der Punkte beim Triominos nach der Spielanleitung. Für 2 bis 5 Spieler, auf Handy, Tablet und Desktop. Nach dem ersten Laden funktioniert sie auch offline und lässt sich auf dem Startbildschirm installieren.

## Funktionen

- **2 bis 5 Spieler** im Uhrzeigersinn, optional mit Namen (max. 20 Zeichen)
- **Startspieler** wird pro Runde ausgewählt
- **Zug erfassen**: Augensumme des gelegten Steins (0 bis 15) und Bonus (Brücke, Sechseck, doppeltes und dreifaches Sechseck). Außerdem Ziehen und Aussetzen
- **Steine ziehen** mit automatischer Strafe, der Vorrat wird mitgezählt (bei 2 bis 4 Spielern)
- **Rundenende**: „Ausgelegt“ mit Bonus und Restpunkten der anderen, oder „Blockade“, bei der jeder seine Restpunkte abzieht. Restpunkte lassen sich pro Stein erfassen
- **Ziel 400 Punkte** (wählbar, auch ohne Ziel). Wer das Ziel erreicht, dessen Runde ist die letzte. Danach gewinnt der höchste Stand
- **Rückgängig**: jede Aktion lässt sich einzeln zurücknehmen
- **Automatisches Speichern** im Browser, auch nach dem Neuladen
- Hell und dunkel (folgt der Systemeinstellung), Dialoge als Bottom-Sheet auf dem Handy

## Punkteregeln

| Ereignis | Punkte |
| --- | --- |
| Gelegter Stein | Augensumme der drei Seiten (0 bis 15, Ziffern 0 bis 5) |
| Bonus Brücke / Sechseck / doppeltes / dreifaches Sechseck | +40 / +50 / +60 / +70 |
| Jeder gezogene Stein | −5 |
| Drei Steine gezogen und nicht angelegt | zusätzlich −10 (insgesamt −25) |
| Letzter Stein gelegt (Runde ausgelegt) | +25 für den Gewinner plus die Restpunkte aller anderen |
| Blockade (niemand kann mehr legen) | Jeder zieht seine Restpunkte von seinem Stand ab |
| Aussetzen (Vorrat leer) | keine Strafe |

**Spielende:** Erreicht ein Spieler das Ziel (Standard 400), wird die laufende Runde noch zu Ende gespielt. Danach gewinnt der höchste Stand. Bei Gleichstand an der Spitze geht das Spiel weiter.

**Vorrat:** Bei 2 Spielern liegen 9 Steine pro Person aus, bei 3 und 4 Spielern je 7, bei insgesamt 56 Steinen. Für 5 Spieler ist die Startzahl in der Anleitung nicht angegeben. Dort zählt die App den Vorrat nicht mit, und die Aussetzen-Option ist immer verfügbar.

## Starten

Die App besteht aus statischen Dateien ohne Build-Schritt.

```bash
npm start            # startet einen lokalen Server auf http://localhost:8080
```

oder direkt mit beliebigem Webserver, z. B. `python3 -m http.server 8080`.

### Auf dem Handy installieren

Die Installation als App und der Offline-Betrieb (Service Worker) brauchen einen **sicheren Kontext**: HTTPS oder `localhost`. Über `http://<IP>` im lokalen Netz funktioniert die App, aber ohne Offline-Betrieb und ohne Installation.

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
| `index.html` | Oberfläche (Einstellungen, Spielstand, Dialoge für Zug, Rundenende und Startspieler) |
| `css/style.css` | Layout, Farben, Responsive-Regeln, Dark Mode |
| `js/scoring.js` | Spiellogik: Ereignisse, Auswertung, Punkte, Vorrat, Spielende |
| `js/app.js` | Verbindung von Oberfläche und Logik, Speichern im `localStorage` |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `manifest.webmanifest` | Installations-Metadaten (Name, Icons, Farben) |
| `icons/` | App-Icons (SVG und PNG) |
| `test/scoring.test.js` | Tests für die Punkteregeln |

## Hinweise zur Pflege

- Jede Aktion wird als Ereignis gespeichert. Punktestand und Zustand werden daraus berechnet. „Rückgängig“ entfernt das letzte Ereignis.
- Die Spieldaten liegen nur im Browser des jeweiligen Geräts (`localStorage`, Schlüssel `triominos-zaehler:v2`). Ein Spiel aus der früheren Version (Schlüssel `v1`) wird nicht übernommen.
- Nach Änderungen an den App-Dateien in `sw.js` die Konstante `CACHE` erhöhen (z. B. `triominos-zaehler-v3`). So werden alte Caches auf den Geräten entfernt.
