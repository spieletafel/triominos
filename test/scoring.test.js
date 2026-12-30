import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addRound,
  cleanName,
  clampPoints,
  createGame,
  isValidTileValue,
  tileSum,
  gameWinner,
  leaderIndices,
  rankings,
  roundEffect,
  scores,
  undoLastRound,
  withTarget,
} from '../js/scoring.js';

const names = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);

test('createGame akzeptiert 2 bis 5 Spieler', () => {
  for (let n = 2; n <= 5; n++) {
    assert.equal(createGame({ names: names(n) }).players.length, n);
  }
});

test('createGame lehnt 1 und 6 Spieler ab', () => {
  assert.throws(() => createGame({ names: names(1) }), RangeError);
  assert.throws(() => createGame({ names: names(6) }), RangeError);
  assert.throws(() => createGame({ names: [] }), RangeError);
});

test('createGame vergibt Standardnamen für leere Namen', () => {
  const game = createGame({ names: ['Anna', '   ', ''] });
  assert.deepEqual(
    game.players.map((p) => p.name),
    ['Anna', 'Spieler 2', 'Spieler 3'],
  );
});

test('createGame verwendet 400 als Standardziel und lehnt unbekannte Ziele ab', () => {
  assert.equal(createGame({ names: names(2) }).target, 400);
  assert.equal(createGame({ names: names(2), target: null }).target, null);
  assert.equal(createGame({ names: names(2), target: 50 }).target, 50);
  assert.throws(() => createGame({ names: names(2), target: 0 }), RangeError);
  assert.throws(() => createGame({ names: names(2), target: -5 }), RangeError);
  assert.throws(() => createGame({ names: names(2), target: '200' }), RangeError);
});

test('cleanName kürzt und normalisiert Whitespace', () => {
  assert.equal(cleanName('  Anna   Maria  '), 'Anna Maria');
  assert.equal(cleanName('x'.repeat(50)).length, 20);
  assert.equal(cleanName(undefined, 'Fallback'), 'Fallback');
});

test('clampPoints erzwingt ganze Zahlen zwischen 0 und 999', () => {
  assert.equal(clampPoints(-5), 0);
  assert.equal(clampPoints('12'), 12);
  assert.equal(clampPoints(3.6), 4);
  assert.equal(clampPoints(5000), 999);
  assert.equal(clampPoints('abc'), 0);
});

test('Gewinner erhält die Summe der Restpunkte der anderen', () => {
  let game = createGame({ names: names(3), target: null });
  game = addRound(game, 0, [0, 12, 30]);
  assert.deepEqual(scores(game), [42, 0, 0]);
});

test('Ohne Abzugsoption verlieren die anderen nichts', () => {
  let game = createGame({ names: names(2), target: null, deductOwn: false });
  game = addRound(game, 1, [7, 0]);
  assert.deepEqual(scores(game), [0, 7]);
  game = addRound(game, 0, [0, 4]);
  assert.deepEqual(scores(game), [4, 7]);
});

test('Mit Abzugsoption verliert jeder andere seine eigenen Restpunkte', () => {
  let game = createGame({ names: names(3), target: null, deductOwn: true });
  game = addRound(game, 0, [0, 5, 18]);
  assert.deepEqual(scores(game), [23, -5, -18]);
  assert.deepEqual(roundEffect(game, game.rounds[0]).deltas, [23, -5, -18]);
});

test('addRound ignoriert den Eintrag des Gewinners und schneidet Werte ab', () => {
  const game = addRound(createGame({ names: names(2) }), 0, [99, 1500]);
  assert.deepEqual(game.rounds[0].remaining, [0, 999]);
});

test('addRound lehnt unbekannte Gewinner ab', () => {
  const game = createGame({ names: names(2) });
  assert.throws(() => addRound(game, 2, [0, 0]), RangeError);
  assert.throws(() => addRound(game, -1, [0, 0]), RangeError);
});

test('addRound verändert das ursprüngliche Spiel nicht', () => {
  const game = createGame({ names: names(2) });
  addRound(game, 0, [0, 3]);
  assert.equal(game.rounds.length, 0);
});

test('undoLastRound entfernt genau die letzte Runde', () => {
  let game = createGame({ names: names(2), target: null });
  game = addRound(game, 0, [0, 3]);
  game = addRound(game, 1, [9, 0]);
  game = undoLastRound(game);
  assert.deepEqual(scores(game), [3, 0]);
  assert.equal(undoLastRound(createGame({ names: names(2) })).rounds.length, 0);
});

test('gameWinner: kein Sieger vor Erreichen des Ziels', () => {
  let game = createGame({ names: names(2), target: 50 });
  game = addRound(game, 0, [0, 49]);
  assert.equal(gameWinner(game), null);
});

test('gameWinner: Sieger, sobald das Ziel erreicht und allein an der Spitze', () => {
  let game = createGame({ names: names(2), target: 50 });
  game = addRound(game, 1, [50, 0]);
  assert.equal(gameWinner(game), 1);
});

test('gameWinner: Gleichstand an der Spitze ergibt keinen Sieger', () => {
  let game = createGame({ names: names(2), target: 10 });
  game = addRound(game, 0, [0, 10]);
  game = addRound(game, 1, [10, 0]);
  assert.deepEqual(scores(game), [10, 10]);
  assert.equal(gameWinner(game), null);
});

test('gameWinner: ohne Ziel gibt es nie einen Sieger', () => {
  let game = createGame({ names: names(2), target: null });
  game = addRound(game, 0, [0, 999]);
  assert.equal(gameWinner(game), null);
});

test('withTarget setzt ein neues Ziel und lehnt ungültige Werte ab', () => {
  const game = createGame({ names: names(2), target: 100 });
  assert.equal(withTarget(game, null).target, null);
  assert.equal(withTarget(game, 77).target, 77);
  assert.throws(() => withTarget(game, 0), RangeError);
});

test('leaderIndices liefert alle Spieler mit dem Höchststand, nur bei positivem Stand', () => {
  assert.deepEqual(leaderIndices([3, 9, 9]), [1, 2]);
  assert.deepEqual(leaderIndices([0, 0]), []);
  assert.deepEqual(leaderIndices([-2, -1]), []);
});

test('rankings vergibt gleiche Plätze bei Gleichstand', () => {
  assert.deepEqual(rankings([10, 30, 10, 5]), [2, 1, 2, 4]);
});

test('tileSum addiert die Augen einzelner Steine', () => {
  assert.equal(tileSum([]), 0);
  assert.equal(tileSum([0, 5, 18]), 23);
});

test('isValidTileValue akzeptiert nur ganze Werte von 0 bis 18', () => {
  assert.equal(isValidTileValue(0), true);
  assert.equal(isValidTileValue(18), true);
  assert.equal(isValidTileValue(19), false);
  assert.equal(isValidTileValue(-1), false);
  assert.equal(isValidTileValue(2.5), false);
});
