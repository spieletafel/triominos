import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze,
  cleanName,
  clampPoints,
  createGame,
  drawTile,
  endRound,
  isValidTileValue,
  leaderIndices,
  passTurn,
  playTile,
  rankings,
  calculationSteps,
  startRound,
  stockFor,
  stuckTurn,
  tileSum,
  turnPoints,
  undoLast,
  withTarget,
} from '../js/scoring.js';

const names = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const newGame = (n = 2, options = {}) => createGame({ names: names(n), ...options });

test('createGame akzeptiert 2 bis 6 Spieler und lehnt andere Zahlen ab', () => {
  for (let n = 2; n <= 6; n++) assert.equal(newGame(n).players.length, n);
  assert.throws(() => newGame(1), RangeError);
  assert.throws(() => newGame(7), RangeError);
});

test('Standardziel ist 400 und ungültige Ziele werden abgelehnt', () => {
  assert.equal(newGame().target, 400);
  assert.equal(newGame(2, { target: null }).target, null);
  assert.throws(() => newGame(2, { target: 0 }), RangeError);
  assert.throws(() => newGame(2, { target: '400' }), RangeError);
});

test('Leere Namen bekommen Standardnamen, Namen werden bereinigt', () => {
  const game = createGame({ names: ['  Anna   Maria ', '', 'x'.repeat(40)] });
  assert.deepEqual(
    game.players.map((p) => p.name),
    ['Anna Maria', 'Spieler 2', 'x'.repeat(20)],
  );
  assert.equal(cleanName(undefined, 'Fallback'), 'Fallback');
});

test('Großer Steinsatz: 84 Steine, Augen bis 18, bis 6 Spieler', () => {
  assert.equal(isValidTileValue(18, 'large'), true);
  assert.equal(isValidTileValue(18), false, 'der Standardsatz endet bei 15');
  assert.equal(isValidTileValue(19, 'large'), false);
  const game = createGame({ names: names(6), set: 'large' });
  assert.equal(game.set, 'large');
  assert.equal(analyze(startRound(game, 0)).player, 0);
  assert.equal(analyze(playTile(startRound(game, 0), 18, 70)).scores[0], 88);
  assert.throws(() => createGame({ names: names(7) }), RangeError);
  assert.throws(() => createGame({ names: names(2), set: 'riesig' }), RangeError);
});

test('Ältere Spiele ohne Steinsatz bleiben beim Standardsatz', () => {
  const legacy = { players: [{ name: 'A' }, { name: 'B' }], target: 400, events: [] };
  const game = drawTile(startRound(legacy, 0));
  assert.equal(analyze(game).stock, 37);
  assert.throws(() => playTile(startRound(legacy, 0), 16), RangeError);
});

test('clampPoints und isValidTileValue begrenzen Eingaben', () => {
  assert.equal(clampPoints(-5), 0);
  assert.equal(clampPoints(5000), 999);
  assert.equal(clampPoints('abc'), 0);
  assert.equal(isValidTileValue(15), true);
  assert.equal(isValidTileValue(16), false);
  assert.equal(isValidTileValue(18), false);
  assert.equal(isValidTileValue(2.5), false);
  assert.equal(tileSum([0, 5, 15]), 20);
});

test('Gelegter Stein zählt seine Augensumme, Bonus kommt dazu', () => {
  let game = startRound(newGame(2), 0);
  game = playTile(game, 12);
  assert.deepEqual(analyze(game).scores, [12, 0]);

  game = playTile(game, 5, 40); // Brücke
  assert.deepEqual(analyze(game).scores, [12, 45]);
});

test('Die Reihenfolge ist im Uhrzeigersinn, der Startspieler beginnt', () => {
  let game = startRound(newGame(3), 1);
  assert.equal(analyze(game).player, 1);
  game = playTile(game, 3);
  assert.equal(analyze(game).player, 2);
  game = playTile(game, 3);
  assert.equal(analyze(game).player, 0);
});

test('Jeder gezogene Stein kostet 5 Punkte, der Spieler bleibt am Zug', () => {
  let game = startRound(newGame(2), 0);
  game = drawTile(game);
  assert.equal(analyze(game).player, 0);
  game = playTile(game, 7);
  assert.deepEqual(analyze(game).scores, [2, 0]); // 7 − 5
});

test('Drei Ziehungen ohne Anlegen: Strafe 25, erst mit „nicht legbar“ endet der Zug', () => {
  let game = startRound(newGame(2), 0);
  for (let i = 0; i < 3; i++) game = drawTile(game);
  assert.equal(analyze(game).player, 0, 'nach dem dritten Ziehen ist derselbe Spieler am Zug');
  assert.equal(analyze(game).drawsInTurn, 3);
  game = stuckTurn(game);
  const state = analyze(game);
  assert.deepEqual(state.scores, [-25, 0]);
  assert.equal(state.player, 1, 'nächster Spieler ist am Zug');
  assert.equal(state.turn, null);
});

test('Der dritte gezogene Stein darf noch gelegt werden', () => {
  let game = startRound(newGame(2), 0);
  for (let i = 0; i < 3; i++) game = drawTile(game);
  game = playTile(game, 10);
  assert.deepEqual(analyze(game).scores, [10 - 15, 0]); // 3 × −5, dann gelegt
  assert.equal(analyze(game).player, 1);
});

test('Nach drei Ziehungen ist kein weiteres Ziehen möglich, und „nicht legbar“ braucht drei Ziehungen', () => {
  let game = startRound(newGame(2), 0);
  assert.throws(() => stuckTurn(game), RangeError);
  game = drawTile(game);
  assert.throws(() => stuckTurn(game), RangeError);
  game = drawTile(game);
  game = drawTile(game);
  assert.throws(() => drawTile(game), RangeError);
});

test('turnPoints: Stein nach drei Ziehungen zählt mit Strafe, „nicht legbar“ mit Zusatzstrafe', () => {
  assert.equal(turnPoints({ draws: 3, played: { value: 10, bonus: 0 }, pass: false, stuck: false, closed: true }), -5);
  assert.equal(turnPoints({ draws: 3, played: null, pass: false, stuck: true, closed: true }), -25);
  assert.equal(turnPoints({ draws: 0, played: null, pass: true, stuck: false, closed: true }), 0);
});

test('Ziehen ist bei leerem Vorrat nicht möglich, Aussetzen nur dann', () => {
  let game = startRound(newGame(2), 0);
  assert.throws(() => passTurn(game), RangeError, 'Vorrat ist noch nicht leer');
  // 2 Spieler mit je 9 Steinen: 56 − 18 = 38 Steine im Vorrat.
  assert.equal(stockFor(2, 0), 38);
  assert.equal(stockFor(3, 0), 35);
  assert.equal(stockFor(4, 0), 28);
  assert.equal(stockFor(5, 0), null, 'bei 5 Spielern ist die Startzahl nicht bekannt');
  assert.equal(stockFor(6, 0, 'large'), null, 'der große Satz hat noch keine Startzahlen');
  while (analyze(game).stock > 0) {
    game = drawTile(game);
    if (analyze(game).drawsInTurn === 3) game = stuckTurn(game);
  }
  assert.throws(() => drawTile(game), RangeError);
  game = passTurn(game);
  assert.equal(analyze(game).player, 1);
});

test('Auslegen: Gewinner erhält 25 Punkte plus Restpunkte der anderen', () => {
  let game = startRound(newGame(3), 0);
  game = playTile(game, 10);
  game = endRound(game, { winner: 0, remaining: [0, 8, 30] });
  const state = analyze(game);
  assert.deepEqual(state.scores, [10 + 25 + 8 + 30, 0, 0]);
  assert.equal(state.open, false);
});

test('Blockade: jeder zieht seine Restpunkte ab', () => {
  let game = startRound(newGame(2), 0);
  game = playTile(game, 9);
  game = endRound(game, { winner: null, remaining: [5, 12] });
  assert.deepEqual(analyze(game).scores, [9 - 5, -12]);
});

test('Ohne offene Runde ist kein Zug möglich, und eine offene Runde blockiert den Start', () => {
  const game = newGame(2);
  assert.throws(() => playTile(game, 3), RangeError);
  const running = startRound(game, 0);
  assert.throws(() => startRound(running, 1), RangeError);
});

test('Ein Spieler über dem Ziel: die laufende Runde ist die letzte', () => {
  let game = startRound(newGame(2, { target: 50 }), 0);
  game = playTile(game, 15, 70); // 85 Punkte
  let state = analyze(game);
  assert.equal(state.lastRoundPending, true);
  assert.equal(state.finished, false, 'Spiel läuft, bis die Runde beendet ist');

  game = endRound(game, { winner: 0, remaining: [0, 3] });
  state = analyze(game);
  assert.equal(state.finished, true);
  assert.equal(state.winner, 0);
});

test('Gleichstand an der Spitze: Das Spiel geht nach der Runde weiter', () => {
  let game = startRound(newGame(2, { target: 50 }), 0);
  game = playTile(game, 15, 40); // Spieler 1: 55 Punkte
  game = playTile(game, 15, 40); // Spieler 2: 55 Punkte
  game = endRound(game, { winner: null, remaining: [0, 0] });
  const state = analyze(game);
  assert.deepEqual(state.scores, [55, 55]);
  assert.equal(state.finished, false);
  assert.equal(state.lastRoundPending, true);
});

test('Ohne Ziel endet das Spiel nie automatisch', () => {
  let game = startRound(newGame(2, { target: null }), 0);
  game = playTile(game, 15, 70);
  game = endRound(game, { winner: 0, remaining: [0, 0] });
  assert.equal(analyze(game).finished, false);
  assert.equal(analyze(withTarget(game, 50)).finished, true);
});

test('undoLast entfernt genau das letzte Ereignis', () => {
  let game = startRound(newGame(2), 0);
  game = playTile(game, 7);
  game = playTile(game, 9);
  game = undoLast(game);
  assert.deepEqual(analyze(game).scores, [7, 0]);
  assert.equal(undoLast(newGame()).events.length, 0);
});

test('leaderIndices und rankings', () => {
  assert.deepEqual(leaderIndices([3, 9, 9]), [1, 2]);
  assert.deepEqual(leaderIndices([0, 0]), []);
  assert.deepEqual(rankings([10, 30, 10, 5]), [2, 1, 2, 4]);
});

test('Rechenschritte: pro Zug eine Zeile, Ziehen und Bonus in derselben Zeile', () => {
  let game = startRound(newGame(2), 0);
  game = drawTile(game);
  game = playTile(game, 12, 40);
  game = endRound(game, { winner: 1, remaining: [3, 0] });
  const steps = calculationSteps(game);
  assert.equal(steps.length, 3, 'Rundenstart, ein Zug, Rundenende');
  assert.equal(steps[1].title, 'P1 legt 12 mit Brücke');
  assert.equal(steps[1].formula, '12 + 40 (Brücke) −5 (1× gezogen) = +47');
  assert.deepEqual(steps[1].totals, [47, 0]);
  assert.deepEqual(steps[2].deltas, [0, 25 + 3]);
  assert.deepEqual(steps[2].totals, [47, 28]);
});

test('Rechenschritte: drei Ziehungen und „nicht legbar“ sind eine Zeile', () => {
  let game = startRound(newGame(2), 0);
  for (let i = 0; i < 3; i++) game = drawTile(game);
  game = stuckTurn(game);
  const steps = calculationSteps(game);
  assert.equal(steps.length, 2);
  assert.equal(steps[1].title, 'P1 kann nicht legen');
  assert.equal(steps[1].formula, '−15 (3× gezogen) −10 (nicht legbar) = −25');
  assert.deepEqual(steps[1].totals, [-25, 0]);
});

test('Rechenschritte: ein laufender Zug zeigt die bisherigen Ziehungen', () => {
  let game = startRound(newGame(2), 0);
  game = drawTile(game);
  const steps = calculationSteps(game);
  assert.equal(steps[1].title, 'P1 zieht (Zug läuft)');
  assert.equal(steps[1].formula, '−5 (1× gezogen) = −5');
});
