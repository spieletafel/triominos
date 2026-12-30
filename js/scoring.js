/**
 * Spiellogik für Triominos nach der Spielanleitung (ohne DOM, daher testbar).
 *
 * Ein Spiel besteht aus Runden. Jede Aktion wird als Ereignis gespeichert:
 *   round  – Runde beginnt, Startspieler
 *   draw   – aktueller Spieler zieht einen Stein
 *   pass   – aktueller Spieler setzt aus (Vorrat leer)
 *   play   – aktueller Spieler legt einen Stein (Augensumme + Bonus)
 *   end    – Runde endet: ausgelegt (Gewinner) oder blockiert (niemand kann legen)
 * Punktestand und Zustand werden daraus berechnet (analyze).
 * „Rückgängig“ entfernt einfach das letzte Ereignis.
 *
 * Punkteregeln:
 *   - Gelegter Stein: Augensumme der drei Seiten (0 bis 15, Ziffern 0 bis 5 auf jeder Seite) plus Bonus.
 *   - Jeder gezogene Stein: −5. Wer drei Steine zieht und nicht anlegen kann: zusätzlich −10.
 *   - Letzter Stein gelegt: +25 und die Restpunkte aller anderen Spieler.
 *   - Blockiert: Jeder zieht seine eigenen Restpunkte ab.
 *   - Erreicht ein Spieler das Ziel, ist die laufende Runde die letzte.
 *     Der höchste Stand gewinnt. Bei Gleichstand an der Spitze wird weitergespielt.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const DEFAULT_TARGET = 400;
/** Vorgaben für das Auswahlfeld. `null` bedeutet „ohne Ziel“. */
export const TARGET_OPTIONS = [100, 150, 200, 250, 300, 400, null];
const MAX_TARGET = 9999;
const MAX_NAME_LENGTH = 20;

export const TILE_COUNT = 56;
export const MAX_TILE_VALUE = 15; // drei Seiten mit je 0 bis 5 Augen
export const MAX_DRAWS = 3;
export const DRAW_PENALTY = 5;
export const STUCK_PENALTY = 10;
export const OUT_BONUS = 25;
export const MAX_REMAINING = 999;

/** Steine pro Spieler zu Beginn. Für 5 Spieler ist keine Angabe bekannt. */
const HAND_SIZE = { 2: 9, 3: 7, 4: 7 };

export const BONUS_OPTIONS = [
  { value: 0, label: 'Kein Bonus' },
  { value: 40, label: 'Brücke' },
  { value: 50, label: 'Sechseck' },
  { value: 60, label: 'Doppeltes Sechseck' },
  { value: 70, label: 'Dreifaches Sechseck' },
];
const BONUS_VALUES = BONUS_OPTIONS.map((bonus) => bonus.value);

/* ───────────── Eingaben prüfen ───────────── */

/** Bereinigt einen Spielernamen: Whitespace zusammenfassen, Länge begrenzen. */
export function cleanName(name, fallback = '') {
  const cleaned = String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned || fallback;
}

/** Gültig sind `null` (ohne Ziel) oder eine positive ganze Zahl. */
export function isValidTarget(target) {
  return target === null || (Number.isInteger(target) && target > 0 && target <= MAX_TARGET);
}

/** Macht aus einer beliebigen Eingabe eine ganze Zahl zwischen 0 und MAX_REMAINING. */
export function clampPoints(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_REMAINING, Math.max(0, n));
}

/** Ein Stein zählt als Summe seiner drei Seiten. */
export function isValidTileValue(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_TILE_VALUE;
}

/** Restpunkte aus einer Liste einzelner Steine. */
export function tileSum(tiles) {
  return tiles.reduce((sum, value) => sum + value, 0);
}

/** Anzahl Steine im Vorrat, oder `null`, wenn die Spielerzahl keine feste Startzahl hat. */
export function stockFor(playerCount, drawsTotal) {
  const hand = HAND_SIZE[playerCount];
  if (hand === undefined) return null;
  return TILE_COUNT - playerCount * hand - drawsTotal;
}

/* ───────────── Spiel anlegen und Aktionen ───────────── */

export function createGame({ names, target = DEFAULT_TARGET } = {}) {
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
    events: [],
  };
}

/** Liefert eine Spielversion mit neuem Zielwert. */
export function withTarget(game, target) {
  if (!isValidTarget(target)) {
    throw new RangeError('Ungültige Zielpunktzahl.');
  }
  return { ...game, target };
}

function withEvent(game, event) {
  return { ...game, events: [...game.events, event] };
}

function requireOpenRound(state) {
  if (!state.open) {
    throw new RangeError('Keine laufende Runde. Bitte zuerst eine Runde starten.');
  }
}

export function startRound(game, starter) {
  const state = analyze(game);
  if (state.open) throw new RangeError('Die laufende Runde muss zuerst beendet werden.');
  if (state.finished) throw new RangeError('Das Spiel ist bereits beendet.');
  if (!Number.isInteger(starter) || starter < 0 || starter >= game.players.length) {
    throw new RangeError('Unbekannter Startspieler.');
  }
  return withEvent(game, { type: 'round', starter });
}

export function drawTile(game) {
  const state = analyze(game);
  requireOpenRound(state);
  if (state.stock !== null && state.stock <= 0) {
    throw new RangeError('Der Vorrat ist leer.');
  }
  if (state.drawsInTurn >= MAX_DRAWS) {
    throw new RangeError('Mehr als drei Steine darf man in einem Zug nicht ziehen. Lege den Stein oder erkläre den Zug für nicht legbar.');
  }
  return withEvent(game, { type: 'draw' });
}

/** Der Spieler kann auch nach dem dritten Ziehen nicht legen: Zug endet mit Strafe. */
export function stuckTurn(game) {
  const state = analyze(game);
  requireOpenRound(state);
  if (!state.turn || state.drawsInTurn < MAX_DRAWS) {
    throw new RangeError('Erst drei Steine ziehen, dann kann der Zug als nicht legbar gelten.');
  }
  return withEvent(game, { type: 'stuck' });
}

export function passTurn(game) {
  const state = analyze(game);
  requireOpenRound(state);
  if (state.stock !== null && state.stock > 0) {
    throw new RangeError('Aussetzen ist nur bei leerem Vorrat erlaubt.');
  }
  return withEvent(game, { type: 'pass' });
}

export function playTile(game, value, bonus = 0) {
  requireOpenRound(analyze(game));
  if (!isValidTileValue(value)) throw new RangeError('Ungültige Augenzahl.');
  if (!BONUS_VALUES.includes(bonus)) throw new RangeError('Ungültiger Bonus.');
  return withEvent(game, { type: 'play', value, bonus });
}

/**
 * Beendet die Runde.
 * `winner` ist der Spieler, der ausgelegt hat, oder `null` bei Blockade.
 * `remaining` enthält die Restpunkte aller Spieler (der Eintrag des Gewinners wird ignoriert).
 */
export function endRound(game, { winner = null, remaining = [] } = {}) {
  requireOpenRound(analyze(game));
  const n = game.players.length;
  if (winner !== null && (!Number.isInteger(winner) || winner < 0 || winner >= n)) {
    throw new RangeError('Unbekannter Gewinner.');
  }
  const values = Array.from({ length: n }, (_, i) =>
    i === winner ? 0 : clampPoints(remaining?.[i]),
  );
  return withEvent(game, { type: 'end', winner, remaining: values });
}

/** Entfernt das letzte Ereignis. */
export function undoLast(game) {
  if (game.events.length === 0) return game;
  return { ...game, events: game.events.slice(0, -1) };
}

/* ───────────── Auswertung ───────────── */

/** Punkte eines Zugs: gelegter Stein plus Bonus, abzüglich Zieh-Strafen. */
export function turnPoints(turn) {
  let points = turn.played ? turn.played.value + turn.played.bonus : 0;
  points -= DRAW_PENALTY * turn.draws;
  if (turn.stuck) points -= STUCK_PENALTY;
  return points;
}

/** Erster Spieler, der nach dem letzten Zug an der Reihe ist (im Uhrzeigersinn). */
function nextPlayerOf(round, n) {
  const last = round.turns[round.turns.length - 1];
  if (!last) return round.starter;
  return (last.player + 1) % n;
}

/** Liefert den offenen Zug oder legt einen neuen an. */
function turnFor(round, n) {
  const last = round.turns[round.turns.length - 1];
  if (last && !last.closed) return last;
  const turn = { player: nextPlayerOf(round, n), draws: 0, played: null, pass: false, stuck: false, closed: false };
  round.turns.push(turn);
  return turn;
}

/**
 * Wertet alle Ereignisse aus.
 * Liefert Punktestände, Rundenübersicht und den aktuellen Zustand.
 */
export function analyze(game) {
  const n = game.players.length;
  const rounds = [];

  for (const event of game.events) {
    if (event.type === 'round') {
      rounds.push({ starter: event.starter, turns: [], drawsTotal: 0, end: null });
      continue;
    }
    const round = rounds[rounds.length - 1];
    if (!round || round.end) continue;

    if (event.type === 'end') {
      round.end = { winner: event.winner, remaining: event.remaining };
      continue;
    }

    const turn = turnFor(round, n);
    if (event.type === 'draw') {
      turn.draws += 1;
      round.drawsTotal += 1;
    } else if (event.type === 'stuck') {
      turn.stuck = true;
      turn.closed = true;
    } else if (event.type === 'pass') {
      turn.pass = true;
      turn.closed = true;
    } else if (event.type === 'play') {
      turn.played = { value: event.value, bonus: event.bonus };
      turn.closed = true;
    }
  }

  const scores = new Array(n).fill(0);
  const roundSummaries = rounds.map((round) => {
    const points = new Array(n).fill(0);
    for (const turn of round.turns) {
      points[turn.player] += turnPoints(turn);
    }
    if (round.end) {
      const { winner, remaining } = round.end;
      if (winner === null) {
        for (let i = 0; i < n; i++) points[i] -= remaining[i] ?? 0;
      } else {
        let gain = OUT_BONUS;
        for (let i = 0; i < n; i++) {
          if (i !== winner) gain += remaining[i] ?? 0;
        }
        points[winner] += gain;
      }
    }
    points.forEach((value, i) => {
      scores[i] += value;
    });
    return {
      starter: round.starter,
      turns: round.turns,
      drawsTotal: round.drawsTotal,
      end: round.end,
      points,
    };
  });

  const last = rounds[rounds.length - 1] ?? null;
  const open = Boolean(last && !last.end);
  let player = null;
  let turn = null;
  let stock = null;
  if (open) {
    const lastTurn = last.turns[last.turns.length - 1];
    if (lastTurn && !lastTurn.closed) {
      turn = lastTurn;
      player = lastTurn.player;
    } else {
      player = nextPlayerOf(last, n);
    }
    stock = stockFor(n, last.drawsTotal);
  }

  const reached = game.target !== null && scores.some((value) => value >= game.target);
  let winner = null;
  if (reached && !open && rounds.length > 0) {
    const top = Math.max(...scores);
    const leaders = scores.reduce((acc, value, i) => (value === top ? [...acc, i] : acc), []);
    if (leaders.length === 1) winner = leaders[0];
  }

  return {
    scores,
    rounds: roundSummaries,
    roundCount: rounds.length,
    open,
    player,
    turn,
    drawsInTurn: turn ? turn.draws : 0,
    stock,
    finished: winner !== null,
    winner,
    lastRoundPending: reached && winner === null,
  };
}

/** Indizes aller Spieler mit dem höchsten positiven Stand (mehrere bei Gleichstand). */
export function leaderIndices(totals) {
  const max = Math.max(...totals);
  if (!(max > 0)) return [];
  return totals.reduce((acc, value, i) => (value === max ? [...acc, i] : acc), []);
}

/** Platzierung pro Spieler (1 = führt, gleiche Stände teilen sich einen Platz). */
export function rankings(totals) {
  return totals.map((value) => 1 + totals.filter((other) => other > value).length);
}

/* ───────────── Rechenschritte ───────────── */

const bonusLabel = (value) => BONUS_OPTIONS.find((bonus) => bonus.value === value)?.label ?? 'Bonus';

/**
 * Erklärt das Spiel Schritt für Schritt. Pro Zug gibt es genau eine Zeile:
 * Ziehen und Bonus werden in derselben Zeile mit verrechnet.
 * Runden-Start und Rundenende stehen als eigene Zeilen.
 */
export function calculationSteps(game) {
  const n = game.players.length;
  const name = (index) => game.players[index].name;
  const signed = (value) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0');
  const stateAt = (count) => analyze({ ...game, events: game.events.slice(0, count) });
  const steps = [];
  const events = game.events;
  let i = 0;

  while (i < events.length) {
    const event = events[i];
    const before = stateAt(i);

    if (event.type === 'round') {
      const after = stateAt(i + 1);
      steps.push({
        title: `Runde ${after.roundCount} beginnt`,
        formula: `Startspieler: ${name(event.starter)}`,
        deltas: after.scores.map((value, j) => value - before.scores[j]),
        totals: after.scores,
      });
      i += 1;
      continue;
    }

    if (event.type === 'end') {
      const after = stateAt(i + 1);
      const deltas = after.scores.map((value, j) => value - before.scores[j]);
      let formula;
      let title;
      if (event.winner === null) {
        title = 'Blockade: niemand kann mehr legen';
        formula = game.players.map((p, j) => `${p.name} ${signed(-event.remaining[j])}`).join(' · ');
      } else {
        let rest = 0;
        for (let j = 0; j < n; j++) if (j !== event.winner) rest += event.remaining[j];
        title = `${name(event.winner)} hat ausgelegt`;
        formula = `${OUT_BONUS} Bonus + ${rest} Restpunkte der anderen = ${signed(deltas[event.winner])}`;
      }
      steps.push({ title, formula, deltas, totals: after.scores });
      i += 1;
      continue;
    }

    // Ein Zug: null oder mehr Ziehungen, danach Legen, Aussetzen oder „nicht legbar“.
    const actor = before.player;
    let j = i;
    let draws = 0;
    while (j < events.length && events[j].type === 'draw') {
      draws += 1;
      j += 1;
    }
    const outcome = j < events.length && ['play', 'pass', 'stuck'].includes(events[j].type) ? events[j] : null;
    if (outcome) j += 1;
    const after = stateAt(j);
    const deltas = after.scores.map((value, k) => value - before.scores[k]);
    const running = j === events.length && !outcome;

    const parts = [];
    let title;
    if (outcome?.type === 'play') {
      parts.push(`${outcome.value}`);
      if (outcome.bonus) parts.push(`+ ${outcome.bonus} (${bonusLabel(outcome.bonus)})`);
      title = `${name(actor)} legt ${outcome.value}${outcome.bonus ? ` mit ${bonusLabel(outcome.bonus)}` : ''}`;
    } else if (outcome?.type === 'stuck') {
      title = `${name(actor)} kann nicht legen`;
    } else if (outcome?.type === 'pass') {
      title = `${name(actor)} setzt aus`;
    } else {
      title = `${name(actor)} zieht${running ? ' (Zug läuft)' : ''}`;
    }
    if (draws) parts.push(`${signed(-DRAW_PENALTY * draws)} (${draws}× gezogen)`);
    if (outcome?.type === 'stuck') parts.push(`${signed(-STUCK_PENALTY)} (nicht legbar)`);
    if (outcome?.type === 'pass') parts.push('keine Punkte');
    const formula = `${parts.join(' ')} = ${signed(deltas[actor])}`;

    steps.push({ title, formula, deltas, totals: after.scores });
    i = j;
  }
  return steps;
}

