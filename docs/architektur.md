# Aufbau der Software

Die App ist eine Webseite ohne Build-Schritt. Sie besteht aus HTML, CSS und ES-Modulen. Die Spiellogik ist vollständig von der Oberfläche getrennt.

## Schichten

| Schicht | Datei | Aufgabe |
| --- | --- | --- |
| Logik | `js/scoring.js` | Ereignisse, Auswertung, Punkte, Vorrat, Spielende. Keine Abhängigkeit zum DOM |
| Oberfläche | `js/app.js` | Zeichnet den Zustand, nimmt Eingaben entgegen, ruft die Logik auf, speichert |
| Darstellung | `css/style.css` | Layout, Farben, Responsive-Regeln, Animation |
| Struktur | `index.html` | Einstellungen, Spielstand, Aktionsbereich, Rechenschritte |
| Offline | `sw.js`, `manifest.webmanifest` | Service Worker und Installation |

## Ereignisse

Ein Spiel ist eine Liste von Ereignissen. Jede Aktion hängt ein neues Ereignis an. Der Zustand wird bei jeder Anzeige aus der Liste berechnet (`analyze`). „Rückgängig“ entfernt das letzte Ereignis.

| Ereignis | Bedeutung |
| --- | --- |
| `round` | Runde beginnt, mit Startspieler |
| `draw` | Aktueller Spieler zieht einen Stein |
| `pass` | Aktueller Spieler setzt aus (Vorrat leer) |
| `play` | Aktueller Spieler legt einen Stein (Augensumme und Bonus) |
| `stuck` | Nach drei Ziehungen: Zug ist „nicht legbar“ |
| `end` | Runde endet, ausgelegt (Gewinner) oder blockiert |

Das Spiel selbst (`createGame`) speichert Spieler, Ziel und Steinsatz (`set`). Ältere Spiele ohne `set` gelten als Standardsatz.

## Ablauf einer Aktion

1. Die Oberfläche ruft eine Aktion aus `scoring.js` auf, zum Beispiel `playTile(game, 12, 40)`.
2. Die Aktion prüft die Eingabe und gibt ein neues Spiel zurück. Ungültige Eingaben werfen einen `RangeError`.
3. `app.js` speichert das Spiel und zeichnet die Oberfläche neu. Fehler erscheinen als kurzer Hinweis.

## Speicher

- Schlüssel im `localStorage`: `triominos-zaehler:v2`.
- Die frühere Version (`v1`) wird nicht übernommen.
- Die Spieldaten bleiben im Browser des Geräts. Es gibt keinen Server.

## Rechenschritte

`calculationSteps(game)` erzeugt pro Zug genau einen Schritt mit Titel, Rechenweg, Veränderung und Zwischenstand. Ziehen und Bonus stehen im selben Schritt. Runde beginnt und Rundenende sind eigene Zeilen.

## Service Worker

`sw.js` liefert zuerst aus dem Netz und fällt auf den Cache zurück. Die Konstante `CACHE` bestimmt den Namen des Caches. Beim Aktivieren werden nur die eigenen alten Caches gelöscht (`PREFIX`), denn alle Apps der Spieletafel teilen sich auf derselben Adresse einen Cache-Speicher. Nach Änderungen an den App-Dateien ist das Netz-zuerst-Verhalten ausreichend, weil die Dateien bei jedem Laden aktualisiert werden. Ein neuer Cache-Name entfernt zusätzlich alte Dateien. Ihn erhöht man bei größeren Änderungen an `sw.js` selbst.

## Tests

- `npm test` führt die Logik-Tests mit dem Node-Test-Runner aus.
- Die Oberfläche wird mit Playwright im Browser geprüft (`npm run e2e`, Tests in `e2e/`). Die Tests laufen auch in GitHub Actions.
