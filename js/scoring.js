/**
 * Spiellogik für den Triominos-Zähler (ohne DOM, daher gut testbar).
 *
 * Ein Spiel besteht aus Spielern, einem Zielwert und einer Liste von Runden.
 * Jede Runde speichert den Gewinner und die Restpunkte aller anderen Spieler.
 * Der Punktestand wird immer aus den Runden berechnet. Dadurch ist
 * „Letzte Runde rückgängig“ trivial und es gibt keine doppelte Buchführung.
 *
 * Regeln:
 *  - Der Gewinner erhält die Summe der Restpunkte aller anderen Spieler.
 *  - Optional („Eigene Restpunkte abziehen“): Jeder andere Spieler verliert
 *    seine eigenen Restpunkte. Der Gewinner verliert nie etwas.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const DEFAULT_TARGET = 400;
/** Vorgaben für das Auswahlfeld. `null` bedeutet „ohne Ziel“, das Spiel wird manuell beendet. */
export const TARGET_OPTIONS = [100, 150, 200, 250, 300, 400, null];
export const MAX_REMAINING = 999;
const MAX_TARGET = 9999;
const MAX_NAME_LENGTH = 20;

/** Gültig sind `null` (ohne Ziel) oder eine positive ganze Zahl. */
export function isValidTarget(target) {
  return target === null || (Number.isInteger(target) && target > 0 && target <= MAX_TARGET);
}

/** Bereinigt einen Spielernamen: Whitespace zusammenfassen, Länge begrenzen. */
export function cleanName(name, fallback = '') {
  const cleaned = String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned || fallback;
}

/** Macht aus einer beliebigen Eingabe eine ganze Zahl zwischen 0 und MAX_REMAINING. */
export function clampPoints(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_REMAINING, Math.max(0, n));
}

/** Höchster Augenwert eines Steins: drei Seiten mit je 0 bis 6 Augen. */
export const MAX_TILE_VALUE = 18;

/** Ein Stein zählt als Summe seiner drei Seiten (0 bis 18). */
export function isValidTileValue(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_TILE_VALUE;
}

/** Restpunkte aus einer Liste einzelner Steine. */
export function tileSum(tiles) {
  return tiles.reduce((sum, value) => sum + value, 0);
}

/** Erstellt ein neues Spiel. Wirft RangeError bei ungültigen Eingaben. */
export function createGame({ names, target = DEFAULT_TARGET, deductOwn = false } = {}) {
  const list = Array.isArray(names) ? names : [];
  if (list.length < MIN_PLAYERS || list.length > MAX_PLAYERS) {
    throw new RangeError(`Spieleranzahl muss zwischen ${MIN_PLAYERS} und ${MAX_PLAYERS} liegen.`);
  }
  if (!isValidTarget(target)) {
    throw new RangeError('Ungültige Zielpunktzahl.');
  }
  return {
    players: list.map((name, i) => ({ name: cleanName(name, `Spieler ${i + 1}`) })),
    target,
    deductOwn: Boolean(deductOwn),
    rounds: [],
  };
}

/** Liefert eine neue Spielversion mit geändertem Zielwert. */
export function withTarget(game, target) {
  if (!isValidTarget(target)) {
    throw new RangeError('Ungültige Zielpunktzahl.');
  }
  return { ...game, target };
}

/**
 * Berechnet, was eine Runde an Punkten bewirkt.
 * Gibt die Änderung pro Spieler (`deltas`) und den Gewinn des Gewinners (`gain`) zurück.
 */
export function roundEffect(game, round) {
  const n = game.players.length;
  const deltas = new Array(n).fill(0);
  let gain = 0;
  for (let i = 0; i < n; i++) {
    if (i === round.winner) continue;
    const points = round.remaining[i] ?? 0;
    gain += points;
    if (game.deductOwn) deltas[i] -= points;
  }
  deltas[round.winner] += gain;
  return { deltas, gain };
}

/** Punktestand aller Spieler (gleiche Reihenfolge wie game.players). */
export function scores(game) {
  const totals = new Array(game.players.length).fill(0);
  for (const round of game.rounds) {
    const { deltas } = roundEffect(game, round);
    deltas.forEach((delta, i) => {
      totals[i] += delta;
    });
  }
  return totals;
}

/**
 * Fügt eine Runde hinzu und gibt ein neues Spiel zurück.
 * `remaining` enthält die Restpunkte pro Spieler. Der Eintrag des Gewinners wird ignoriert.
 */
export function addRound(game, winner, remaining) {
  const n = game.players.length;
  if (!Number.isInteger(winner) || winner < 0 || winner >= n) {
    throw new RangeError('Unbekannter Gewinner.');
  }
  const values = Array.from({ length: n }, (_, i) =>
    i === winner ? 0 : clampPoints(remaining?.[i]),
  );
  return { ...game, rounds: [...game.rounds, { winner, remaining: values }] };
}

/** Entfernt die letzte Runde. */
export function undoLastRound(game) {
  if (game.rounds.length === 0) return game;
  return { ...game, rounds: game.rounds.slice(0, -1) };
}

/**
 * Indizes aller Spieler mit dem höchsten positiven Stand.
 * Bei Gleichstand sind das mehrere Spieler. Liegt der Höchststand bei 0 oder darunter, ist die Liste leer.
 */
export function leaderIndices(totals) {
  const max = Math.max(...totals);
  if (!(max > 0)) return [];
  return totals.reduce((acc, value, i) => (value === max ? [...acc, i] : acc), []);
}

/** Platzierung pro Spieler (1 = führt, gleiche Stände teilen sich einen Platz). */
export function rankings(totals) {
  return totals.map((value) => 1 + totals.filter((other) => other > value).length);
}

/**
 * Index des Siegers, sobald ein Spieler das Ziel erreicht hat und allein an der Spitze steht.
 * Ohne Ziel oder bei Gleichstand an der Spitze gibt es noch keinen Sieger (`null`).
 */
export function gameWinner(game) {
  if (game.target === null || game.rounds.length === 0) return null;
  const totals = scores(game);
  const max = Math.max(...totals);
  if (max < game.target) return null;
  const leaders = totals.reduce((acc, value, i) => (value === max ? [...acc, i] : acc), []);
  return leaders.length === 1 ? leaders[0] : null;
}
