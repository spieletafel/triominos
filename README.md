# Triominos-Zähler

Eine responsive Web-App (PWA) zum Zählen der Punkte beim Triominos nach der Spielanleitung. Für 2 bis 6 Spieler, auf Handy, Tablet und Desktop. Nach dem ersten Laden funktioniert sie auch offline und lässt sich auf dem Startbildschirm installieren.

Live-Version: <https://spieletafel.github.io/triominos/> (siehe [Veröffentlichung](docs/veroeffentlichen.md)).

## Funktionen

- **2 bis 6 Spieler** im Uhrzeigersinn, optional mit Namen (max. 20 Zeichen)
- **Steinsatz wählbar:** 56 Steine (Ziffern 0 bis 5) oder 84 Steine (Ziffern 0 bis 6). Mit 6 Spielern ist der große Satz vorgewählt
- **Startspieler** wird pro Runde ausgewählt. Danach öffnet der Aktionsbereich sofort den ersten Zug
- **Zug erfassen:** Augensumme des gelegten Steins und Bonus (Brücke, Sechseck, doppeltes und dreifaches Sechseck). Außerdem Ziehen, Aussetzen und „nicht legbar“
- **Steine ziehen** mit automatischer Strafe. Der Vorrat wird mitgezählt, wenn die Startzahl bekannt ist
- **Rundenende:** „Ausgelegt“ mit Bonus und Restpunkten der anderen, oder „Blockade“, bei der jeder seine Restpunkte abzieht. Restpunkte lassen sich als Summe oder pro Stein erfassen
- **Ziel 400 Punkte** (wählbar, auch ohne Ziel). Wer das Ziel erreicht, dessen Runde ist die letzte. Danach gewinnt der höchste Stand
- **Rechenschritte:** Jeder Zug steht mit Rechenweg und Zwischenstand in einer Zeile. Auf großen Bildschirmen neben dem Spielstand
- **Rückgängig:** jede Aktion lässt sich einzeln zurücknehmen
- **Automatisches Speichern** im Browser, auch nach dem Neuladen
- **Keine Bildschirmsperre:** Der Bildschirm bleibt eingeschaltet, solange die App offen ist. Über den Knopf „Keine Bildschirmsperre“ in der Kopfzeile abschaltbar. Genutzt werden die Screen Wake Lock API oder, wo die fehlt, ein stummes Video im Hintergrund. Auf dem iPhone muss dafür einmal getippt werden
- Hell und dunkel (folgt der Systemeinstellung)

Die Bedienung findet im Aktionsbereich unter dem Spielstand statt. Es gibt keine Popups für Zug, Startspieler oder Rundenende. Nur das Bestätigen von Löschen und Zurücknehmen öffnet ein kleines Fenster.

## Punkteregeln

| Ereignis | Punkte |
| --- | --- |
| Gelegter Stein | Augensumme der drei Seiten (0 bis 15 im Standardsatz, 0 bis 18 im großen Satz) |
| Bonus Brücke / Sechseck / doppeltes / dreifaches Sechseck | +40 / +50 / +60 / +70 |
| Jeder gezogene Stein | −5 |
| Drei Steine gezogen und nicht angelegt | zusätzlich −10 (insgesamt −25) |
| Letzter Stein gelegt (Runde ausgelegt) | +25 für den Gewinner plus die Restpunkte aller anderen |
| Blockade (niemand kann mehr legen) | Jeder zieht seine Restpunkte von seinem Stand ab |
| Aussetzen (Vorrat leer) | keine Strafe |

Die vollständige Umsetzung, Beispiele und offene Punkte stehen in [docs/regeln.md](docs/regeln.md).

**Spielende:** Erreicht ein Spieler das Ziel (Standard 400), wird die laufende Runde noch zu Ende gespielt. Danach gewinnt der höchste Stand. Bei Gleichstand an der Spitze geht das Spiel weiter.

## Steinsätze und Vorrat

| Satz | Steine | Ziffern | Augensumme | Startzahl je Spieler |
| --- | --- | --- | --- | --- |
| Standard | 56 | 0 bis 5 | 0 bis 15 | 2 Spieler: 9, 3 und 4 Spieler: 7 |
| Groß | 84 | 0 bis 6 | 0 bis 18 | noch nicht festgelegt |

Die Steine eines Satzes sind alle Kombinationen aus drei Ziffern, jede genau einmal (56 = C(8,3), 84 = C(9,3)).

Der **Vorrat** ist `Steine − Spieler × Startzahl − gezogene Steine der Runde`. Er wird pro Runde neu berechnet. Ist die Startzahl für Satz und Spielerzahl nicht bekannt, zeigt die App den Vorrat nicht an. Dann darf man beliebig oft ziehen, und das Aussetzen ist immer möglich. Das betrifft den großen Satz und 5 oder 6 Spieler im Standardsatz.

## Starten

Die App besteht aus statischen Dateien ohne Build-Schritt.

```bash
npm start            # startet einen lokalen Server auf http://localhost:8080
```

Oder mit einem beliebigen Webserver, zum Beispiel `python3 -m http.server 8080`.

### Auf dem Handy installieren

Die Installation als App und der Offline-Betrieb (Service Worker) brauchen einen **sicheren Kontext**: HTTPS oder `localhost`. Über `http://<IP>` im lokalen Netz funktioniert die App, aber ohne Offline-Betrieb und ohne Installation.

- **iPhone/iPad (Safari):** Teilen → „Zum Home-Bildschirm“
- **Android (Chrome):** Menü → „App installieren“

## Tests

Die Spiellogik liegt in `js/scoring.js` und hat keine Abhängigkeit zur Oberfläche. Tests laufen mit dem eingebauten Test-Runner von Node.js (≥ 18):

```bash
npm test
```

Die Oberfläche wird mit Playwright im Browser geprüft (Einrichtung, Zug, nicht legbar, Runde beenden, Rückgängig, sechs Spieler mit großem Satz). Die Tests liegen in `e2e/`:

```sh
npm install
npx playwright install chromium
python3 -m http.server 8080 &     # oder ein anderer statischer Server
npm run e2e                       # TRIOMINOS_URL=http://127.0.0.1:8080/index.html als Standard
```

Auf GitHub laufen beide Testarten bei jedem Push (`.github/workflows/test.yml`).

## Dokumentation

| Datei | Inhalt |
| --- | --- |
| [README.md](README.md) | Überblick, Start, Tests, Dateien |
| [docs/regeln.md](docs/regeln.md) | Umsetzung der Spielregeln, Beispiele, offene Punkte |
| [docs/veroeffentlichen.md](docs/veroeffentlichen.md) | Veröffentlichung als GitHub Pages |
| [docs/architektur.md](docs/architektur.md) | Aufbau der Software, Ereignisse, Speicher, Service Worker |

## Dateien

| Datei | Zweck |
| --- | --- |
| `index.html` | Oberfläche: Einstellungen, Spielstand, Aktionsbereich, Rechenschritte |
| `css/style.css` | Layout, Farben, Responsive-Regeln, Dark Mode, Animation |
| `js/scoring.js` | Spiellogik: Steinsätze, Ereignisse, Auswertung, Punkte, Vorrat, Spielende, Rechenschritte |
| `js/app.js` | Verbindung von Oberfläche und Logik, Speichern im `localStorage` |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `manifest.webmanifest` | Installations-Metadaten (Name, Icons, Farben) |
| `icons/` | App-Icons (SVG und PNG) |
| `test/scoring.test.js` | Tests für die Punkteregeln |
| `e2e/` | Browser-Tests mit Playwright (`npm run e2e`) |
| `docs/` | Ausführliche Dokumentation |
| `LICENSE` | MIT-Lizenz |

## Marke und Hinweis

„Triominos“ ist eine Marke bzw. ein geschützter Begriff des jeweiligen Rechteinhabers. Diese App ist ein **inoffizielles** Hilfsmittel zum Zählen der Punkte. Sie wurde nicht vom Hersteller des Spiels entwickelt, geprüft oder unterstützt und steht in keiner Verbindung zu ihm. Die App ist unter der MIT-Lizenz veröffentlicht (siehe `LICENSE`).
