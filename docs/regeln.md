# Regeln und ihre Umsetzung

Diese Datei beschreibt, wie die App die Spielregeln umsetzt. Die Logik steht in `js/scoring.js`, die Tests in `test/scoring.test.js`.

## Ablauf eines Spiels

1. **Einstellungen:** Spielerzahl (2 bis 6), Namen, Steinsatz (56 oder 84 Steine) und Zielpunktzahl (Standard 400, oder ohne Ziel).
2. **Runde:** Vor jeder Runde wird der Startspieler gewählt. Danach geht es im Uhrzeigersinn weiter.
3. **Zug:** Der aktive Spieler legt genau einen Stein, zieht einen Stein, setzt aus oder erklärt den Zug für „nicht legbar“.
4. **Rundenende:** Ein Spieler legt den letzten Stein (Runde ausgelegt), oder niemand kann mehr legen (Blockade).
5. **Spielende:** Erreicht ein Spieler das Ziel, wird die laufende Runde noch zu Ende gespielt. Danach gewinnt der höchste Stand.

## Punkte

| Ereignis | Berechnung | Beispiel |
| --- | --- | --- |
| Stein legen | Augensumme + Bonus | 12 + Brücke 40 = +52 |
| Stein ziehen | −5 je Stein | 2 Steine gezogen: −10 |
| Drei Steine gezogen, nicht legbar | −5 je Stein, dazu −10 | −15 − 10 = −25 |
| Aussetzen (Vorrat leer) | keine Punkte | 0 |
| Runde ausgelegt | Gewinner: +25 und die Restpunkte aller anderen. Die anderen verlieren nichts. | 25 + 11 = +36 |
| Blockade | Jeder zieht seine Restpunkte von seinem Stand ab | −10 und −5 |

Die Bonus-Werte: Brücke +40, Sechseck +50, doppeltes Sechseck +60, dreifaches Sechseck +70.

### Der dritte Stein

Nach dem dritten Ziehen darf der Spieler den gezogenen Stein noch legen. Erst wenn er auch dann nicht anlegen kann, wählt er „Nicht legbar“. Dieser Zug kostet zusätzlich 10 Punkte, insgesamt also 25.

### Letzter Stein

Der Spieler, der den letzten Stein legt, bekommt in der Eingabe „Das ist mein letzter Stein“ angehakt. Danach öffnet sich das Rundenende mit dem Gewinner vorausgewählt. Die Restpunkte der anderen Spieler werden als Summe oder pro Stein erfasst.

## Vorrat

Der Vorrat ist die Zahl der Steine, die noch gezogen werden können:

```
Vorrat = Steine des Satzes − Spieler × Startzahl − gezogene Steine der Runde
```

Jede Runde beginnt mit einer neuen Verteilung. Der Vorrat wird deshalb pro Runde berechnet.

| Satz | Spieler | Startzahl | Beispiel: Vorrat zu Rundenbeginn |
| --- | --- | --- | --- |
| Standard (56) | 2 | 9 | 56 − 18 = 38 |
| Standard (56) | 3 oder 4 | 7 | 56 − 21 = 35 oder 56 − 28 = 28 |
| Groß (84) | beliebig | nicht festgelegt | nicht angezeigt |
| Standard (56) | 5 oder 6 | nicht festgelegt | nicht angezeigt |

Ist der Vorrat unbekannt, darf man beliebig oft ziehen und immer aussetzen. Bei bekanntem Vorrat ist Aussetzen nur bei leerem Vorrat erlaubt, und Ziehen ist nur möglich, solange Steine übrig sind.

## Steinsätze

Ein Satz enthält alle Kombinationen aus drei Ziffern, jede genau einmal:

- **Standard:** Ziffern 0 bis 5. Das sind C(8,3) = 56 Steine. Die höchste Augensumme ist 5 + 5 + 5 = 15.
- **Groß:** Ziffern 0 bis 6. Das sind C(9,3) = 84 Steine. Die höchste Augensumme ist 18.

Die Auswahl der Augenzahl im Zug zeigt nur die Werte des gewählten Satzes. Ältere Spiele ohne Angabe nutzen den Standardsatz.

## Zielpunktzahl

- Standard ist 400. Vorgaben: 100, 150, 200, 250, 300, 400 oder ohne Ziel.
- Erreicht ein Spieler das Ziel, ist die laufende Runde die letzte. Das Spiel endet mit dem Rundenende, wenn der höchste Stand eindeutig ist.
- Bei Gleichstand an der Spitze spielt man weiter, bis die Führung eindeutig ist.
- „Ohne Ziel weiterspielen“ hebt das Ziel auf. Das Spiel endet dann nur, wenn man es selbst beendet.

## Offene Punkte

Die folgenden Punkte sind in der Spielanleitung nicht eindeutig beschrieben oder noch nicht festgelegt. Die App macht dazu keine Annahme, sondern zeigt den Vorrat nicht an.

- **Startzahl für den großen Satz (84 Steine).** Solange sie fehlt, zeigt die App keinen Vorrat.
- **Startzahl für 5 und 6 Spieler im Standardsatz.** Dasselbe gilt hier.
- **Startspieler.** Die App erfasst nur, wer beginnt. Wie er bestimmt wird (zum Beispiel durch Ziehen), bleibt dem Spiel überlassen.

Sobald diese Angaben feststehen, lassen sie sich in `TILE_SETS` in `js/scoring.js` eintragen. Die Tests zu `stockFor` müssen dann angepasst werden.
