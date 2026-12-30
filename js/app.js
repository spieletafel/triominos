import {
  BONUS_OPTIONS,
  DEFAULT_TARGET,
  DRAW_PENALTY,
  MAX_DRAWS,
  MAX_PLAYERS,
  MAX_REMAINING,
  MAX_TILE_VALUE,
  MIN_PLAYERS,
  OUT_BONUS,
  STUCK_PENALTY,
  TARGET_OPTIONS,
  analyze,
  calculationSteps,
  cleanName,
  clampPoints,
  createGame,
  drawTile,
  endRound,
  leaderIndices,
  passTurn,
  playTile,
  rankings,
  startRound,
  stuckTurn,
  tileSum,
  undoLast,
  withTarget,
} from './scoring.js';

const STORAGE_KEY = 'triominos-zaehler:v2';
const MINUS = '\u2212';

/* ───────────────────────── Hilfsfunktionen ───────────────────────── */

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

/** Kleiner DOM-Helfer. Texte werden immer als textContent gesetzt, nie als HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'value') node.value = value;
    else if (key === 'style') {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith('--')) node.style.setProperty(prop, v);
        else node.style[prop] = v;
      }
    } else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** Spielerfarbe als CSS-Variable (--c), definiert in css/style.css. */
const playerColor = (index) => ({ '--c': `var(--p${index})` });
const initial = (name) => (name.trim().charAt(0) || '?').toUpperCase();
const signed = (value) => (value > 0 ? `+${value}` : value < 0 ? `${MINUS}${Math.abs(value)}` : '0');
const STUCK_TOTAL = DRAW_PENALTY * MAX_DRAWS + STUCK_PENALTY;

/** Entfernt leere Einträge (null, false), bevor sie an replaceChildren gehen. */
const nodes = (...items) => items.filter((item) => item !== null && item !== undefined && item !== false);

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2800);
}

/* ───────────────────────── Speicher ───────────────────────── */

function isStoredGame(data) {
  return (
    Boolean(data) &&
    Array.isArray(data.players) &&
    data.players.length >= MIN_PLAYERS &&
    data.players.length <= MAX_PLAYERS &&
    Array.isArray(data.events)
  );
}

function loadGame() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return isStoredGame(data) ? data : null;
  } catch {
    return null;
  }
}

function saveGame() {
  try {
    if (game) localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    toast('Speichern nicht möglich. Der Browser-Speicher ist voll oder deaktiviert.');
  }
}

/* ───────────────────────── Zustand ───────────────────────── */

let game = loadGame();

/** Eingaben im Einstellungsformular. */
const draft = { count: MIN_PLAYERS, names: [], target: DEFAULT_TARGET };

/** Auswahl im Zug-Dialog. */
const turnChoice = { value: null, bonus: 0, last: false };

/** Auswahl im Dialog „Rundenende“. */
const endChoice = {
  mode: null, // 'out' | 'blocked' | null
  winner: null,
  points: [],
  tiles: [],
  tilesOpen: new Set(),
  rows: [],
};

/**
 * Führt eine Aktion aus, speichert und zeichnet neu.
 * Fehler (z. B. „Vorrat ist leer“) erscheinen als Hinweis, der Stand bleibt unverändert.
 */
function run(action) {
  try {
    game = action(game);
    saveGame();
    render();
    return true;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

/* ───────────────────────── Bestätigungsdialog ───────────────────────── */

function confirmDialog({ title, text, okLabel = 'OK', danger = false }) {
  const dialog = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  const ok = $('#confirm-ok');
  ok.textContent = okLabel;
  ok.className = danger ? 'btn danger' : 'btn primary';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

/* ───────────────────────── Bildschirme ───────────────────────── */

function showScreen(name) {
  $('#screen-setup').hidden = name !== 'setup';
  $('#screen-game').hidden = name !== 'game';
  const heading = name === 'setup' ? $('#setup-title') : $('#game-title');
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

/* ───────────────────────── Einstellungen ───────────────────────── */

function buildTargetOptions() {
  $('#target-select').replaceChildren(
    ...TARGET_OPTIONS.map((target) =>
      el('option', {
        value: target === null ? 'none' : String(target),
        text: target === null ? 'Ohne Ziel (manuell beenden)' : `${target} Punkte`,
      }),
    ),
  );
}

function renderNameFields() {
  $('#name-fields').replaceChildren(
    ...Array.from({ length: draft.count }, (_, i) => {
      const id = `name-${i}`;
      return el(
        'div',
        { class: 'name-field', style: playerColor(i) },
        el('label', { for: id, text: `Spieler ${i + 1}` }),
        el('input', {
          type: 'text',
          id,
          name: id,
          maxlength: 20,
          autocomplete: 'off',
          autocapitalize: 'words',
          placeholder: `Spieler ${i + 1}`,
          value: draft.names[i] ?? '',
          'data-idx': i,
        }),
      );
    }),
  );
}

function syncSetupForm() {
  for (const radio of $$('input[name=count]')) {
    radio.checked = Number(radio.value) === draft.count;
  }
  $('#target-select').value = draft.target === null ? 'none' : String(draft.target);
  renderNameFields();
}

function openSetup() {
  if (game) {
    draft.count = game.players.length;
    draft.names = game.players.map((p) => p.name);
    draft.target = game.target;
  }
  syncSetupForm();
  $('#back-to-game').hidden = !game;
  showScreen('setup');
}

/* ───────────────────────── Anzeige ───────────────────────── */

function render() {
  const s = analyze(game);
  renderMeta(s);
  renderBanner(s);
  renderScoreboard(s);
  renderRoundPanel(s);
  renderHistory(s);
  renderSteps();
  $('#undo-btn').disabled = game.events.length === 0;
}

/** Rechenschritte, neueste zuerst. Auf breiten Bildschirmen steht die Liste neben dem Spielstand. */
function renderSteps() {
  const steps = calculationSteps(game).reverse();
  $('#steps-list').replaceChildren(
    ...(steps.length
      ? steps.map((step) =>
          el(
            'li',
            {},
            el(
              'div',
              { class: 'step-head' },
              el('p', { class: 'step-title', text: step.title }),
              el('span', { class: 'step-delta', text: signed(step.deltas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)) }),
            ),
            el('p', { class: 'step-formula', text: step.formula }),
            el('p', {
              class: 'step-totals',
              text: 'Stand: ' + game.players.map((p, i) => `${p.name} ${signed(step.totals[i])}`).join(' · '),
            }),
          ),
        )
      : [el('li', { class: 'empty', text: 'Noch keine Rechenschritte.' })]),
  );
}

function renderMeta(s) {
  const stock = s.open ? (s.stock === null ? 'Vorrat unbekannt' : `Vorrat ${s.stock}`) : null;
  $('#game-meta').textContent = [
    `Runde ${Math.max(1, s.roundCount)}`,
    game.target === null ? 'ohne Ziel' : `Ziel ${game.target} Punkte`,
    stock,
  ]
    .filter(Boolean)
    .join(' · ');
}

function renderBanner(s) {
  const banner = $('#banner');
  banner.hidden = !s.finished && !s.lastRoundPending;
  banner.classList.toggle('soft', !s.finished);
  $('#banner-actions').hidden = !s.finished;
  if (s.finished) {
    $('#banner-title').textContent = `${game.players[s.winner].name} gewinnt mit ${s.scores[s.winner]} Punkten!`;
  } else {
    $('#banner-title').textContent =
      'Letzte Runde: Ein Spieler hat das Ziel erreicht. Diese Runde wird noch zu Ende gespielt.';
  }
}

function renderScoreboard(s) {
  const totals = s.scores;
  const leaders = leaderIndices(totals);
  const ranks = rankings(totals);
  const target = game.target;

  $('#scoreboard').replaceChildren(
    ...game.players.map((player, i) => {
      const score = totals[i];
      const isWinner = s.winner === i;
      const isTurn = s.open && s.player === i;
      const isLeader = leaders.includes(i);
      const badge = isWinner ? 'Sieger' : isTurn ? 'Am Zug' : isLeader ? 'Führt' : null;
      const percent = target ? Math.max(0, Math.min(100, (score / target) * 100)) : 0;
      const status =
        target === null
          ? `Platz ${ranks[i]}`
          : `Platz ${ranks[i]} · noch ${Math.max(0, target - score)} bis ${target}`;

      return el(
        'article',
        {
          class: `player-card${isWinner || isLeader ? ' is-leader' : ''}${isTurn ? ' is-turn' : ''}`,
          style: playerColor(i),
          'aria-label': `${player.name}: ${score} Punkte`,
        },
        el(
          'div',
          { class: 'player-head' },
          el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
          el('h2', { class: 'pname', text: player.name }),
          badge ? el('span', { class: 'lead-badge', text: badge }) : null,
        ),
        el('p', { class: 'score', text: String(score) }),
        target !== null
          ? el(
              'div',
              {
                class: 'bar',
                role: 'progressbar',
                'aria-label': `Fortschritt ${player.name}`,
                'aria-valuemin': 0,
                'aria-valuemax': target,
                'aria-valuenow': Math.max(0, Math.min(target, score)),
              },
              el('span', { style: { width: `${percent}%` } }),
            )
          : null,
        el('p', { class: 'sub', text: status }),
      );
    }),
  );
}

function renderRoundPanel(s) {
  const panel = $('#round-panel');
  panel.hidden = s.finished;
  if (s.finished) {
    panel.replaceChildren();
    return;
  }

  if (s.open) {
    const name = game.players[s.player].name;
    panel.replaceChildren(
      ...nodes(
      el('p', { class: 'eyebrow', text: 'Am Zug' }),
      el('h2', { class: 'turn-name', text: name, style: playerColor(s.player) }),
      s.drawsInTurn
        ? el('p', { class: 'hint', text: `In diesem Zug gezogen: ${s.drawsInTurn} von ${MAX_DRAWS}` })
        : null,
      el('button', {
        type: 'button',
        class: 'btn primary big block',
        text: `Zug von ${name}`,
        onclick: openTurnDialog,
      }),
      el('button', {
        type: 'button',
        class: 'btn ghost block',
        text: 'Runde beenden',
        onclick: () => openEndDialog(null),
      }),
      ),
    );
  } else {
    panel.replaceChildren(
      el('p', {
        class: 'eyebrow',
        text: s.roundCount ? `Runde ${s.roundCount} beendet` : 'Noch keine Runde',
      }),
      el('button', {
        type: 'button',
        class: 'btn primary big block',
        text: `Runde ${s.roundCount + 1} starten`,
        onclick: openStartDialog,
      }),
    );
  }
}

function renderHistory(s) {
  $('#round-count').textContent = String(s.rounds.length);
  const items = s.rounds
    .map((round, index) => ({ round, number: index + 1 }))
    .reverse()
    .map(({ round, number }) => {
      let title = `Runde ${number}: läuft`;
      if (round.end) {
        title =
          round.end.winner === null
            ? `Runde ${number}: niemand konnte mehr legen`
            : `Runde ${number}: ${game.players[round.end.winner].name} hat ausgelegt`;
      }
      const detail = game.players.map((p, i) => `${p.name} ${signed(round.points[i])}`).join(' · ');
      return el(
        'li',
        {},
        el('p', { class: 'round-title', text: title }),
        el('p', { class: 'round-detail', text: `${detail} · ${round.turns.length} Züge` }),
      );
    });

  $('#history-list').replaceChildren(
    ...(items.length ? items : [el('li', { class: 'empty', text: 'Noch keine Runde gespielt.' })]),
  );
}

/* ───────────────────────── Startspieler ───────────────────────── */

function openStartDialog() {
  const s = analyze(game);
  if (s.finished || s.open) return;
  $('#start-title').textContent = `Wer beginnt Runde ${s.roundCount + 1}?`;
  $('#start-choices').replaceChildren(
    ...game.players.map((player, i) =>
      el(
        'button',
        {
          type: 'button',
          class: 'winner-choice',
          style: playerColor(i),
          onclick: () => {
            if (run((g) => startRound(g, i))) {
              $('#start-dialog').close();
              openTurnDialog();
            }
          },
        },
        el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
        el('span', { class: 'pname', text: player.name }),
      ),
    ),
  );
  $('#start-dialog').showModal();
}

/* ───────────────────────── Zug ───────────────────────── */

function openTurnDialog() {
  if (!analyze(game).open) return;
  turnChoice.value = null;
  turnChoice.bonus = 0;
  turnChoice.last = false;
  renderTurnDialog();
  $('#turn-dialog').showModal();
}

function renderTurnDialog() {
  const s = analyze(game);
  const name = game.players[s.player].name;
  $('#turn-title').textContent = `Zug von ${name}`;

  const values = Array.from({ length: MAX_TILE_VALUE + 1 }, (_, v) => v);
  const stockText = s.stock === null ? 'Vorrat unbekannt (5 Spieler)' : `Vorrat ${s.stock}`;
  const canDraw = (s.stock === null || s.stock > 0) && s.drawsInTurn < MAX_DRAWS;
  const canStuck = s.drawsInTurn >= MAX_DRAWS;
  const canPass = s.stock === null || s.stock === 0;
  const playLabel =
    turnChoice.value === null
      ? 'Stein legen'
      : `Stein legen (+${turnChoice.value + turnChoice.bonus} Punkte)`;

  const projected = turnChoice.value === null ? null : s.scores[s.player] + turnChoice.value + turnChoice.bonus;
  $('#turn-body').replaceChildren(
    ...nodes(
    el(
      'div',
      { class: 'standings', 'aria-label': 'Zwischenstand' },
      ...game.players.map((player, i) => {
        const current = s.scores[i];
        const preview = projected !== null && i === s.player ? ` → ${signed(projected)}` : '';
        return el(
          'div',
          { class: 'standing', style: playerColor(i) },
          el('span', { class: 'standing-name', text: player.name }),
          el('span', { class: 'standing-score', text: `${signed(current)}${preview}` }),
        );
      }),
    ),
    el('p', {
      class: 'hint',
      text: `In diesem Zug gezogen: ${s.drawsInTurn} von ${MAX_DRAWS} · ${stockText}`,
    }),
    el(
      'fieldset',
      { class: 'field' },
      el('legend', { text: 'Augensumme des gelegten Steins (alle drei Seiten)' }),
      el(
        'div',
        { class: 'tile-grid' },
        ...values.map((value) =>
          el('button', {
            type: 'button',
            class: 'tile-chip',
            text: String(value),
            'aria-label': `${value} Augen`,
            'aria-pressed': String(turnChoice.value === value),
            onclick: () => {
              turnChoice.value = value;
              renderTurnDialog();
            },
          }),
        ),
      ),
    ),
    el(
      'fieldset',
      { class: 'field' },
      el('legend', { text: 'Bonus' }),
      el(
        'div',
        { class: 'option-list' },
        ...BONUS_OPTIONS.map((bonus) =>
          el(
            'button',
            {
              type: 'button',
              class: 'option',
              'aria-pressed': String(turnChoice.bonus === bonus.value),
              onclick: () => {
                turnChoice.bonus = bonus.value;
                renderTurnDialog();
              },
            },
            el('span', { text: bonus.label }),
            el('strong', { text: bonus.value ? `+${bonus.value}` : '0' }),
          ),
        ),
      ),
    ),
    el(
      'label',
      { class: 'check' },
      el('input', {
        type: 'checkbox',
        checked: turnChoice.last,
        onchange: (event) => {
          turnChoice.last = event.target.checked;
        },
      }),
      el('span', { text: 'Das ist mein letzter Stein (die Runde endet)' }),
    ),
    el('button', {
      type: 'button',
      class: 'btn primary big block',
      text: playLabel,
      disabled: turnChoice.value === null,
      onclick: playChosen,
    }),
    el('p', { class: 'section-title', text: 'Oder nicht legen' }),
    el('button', {
      type: 'button',
      class: 'btn ghost block',
      text: `Stein ziehen (${MINUS}${DRAW_PENALTY})`,
      disabled: !canDraw,
      onclick: drawChosen,
    }),
    canStuck
      ? el('button', {
          type: 'button',
          class: 'btn danger block',
          text: `Nicht legbar: Zug beenden (${MINUS}${STUCK_PENALTY} zusätzlich)`,
          onclick: stuckChosen,
        })
      : null,
    canPass
      ? el('button', {
          type: 'button',
          class: 'btn ghost block',
          text: 'Aussetzen (Vorrat leer)',
          onclick: passChosen,
        })
      : null,
    el('button', {
      type: 'button',
      class: 'btn ghost block',
      text: 'Runde beenden (niemand kann mehr legen)',
      onclick: () => {
        $('#turn-dialog').close();
        openEndDialog(null);
      },
    }),
    el(
      'p',
      { class: 'rule-note' },
      `Jeder gezogene Stein kostet ${DRAW_PENALTY} Punkte. Nach dem dritten Stein darf er noch gelegt werden. Kann man auch den nicht anlegen, kostet der Zug zusätzlich ${STUCK_PENALTY} Punkte.`,
    ),
    ),
  );
}

/**
 * Nach einem abgeschlossenen Zug öffnet der Dialog sofort für den nächsten Spieler.
 * So muss niemand jedes Mal auf „Zug von …“ tippen.
 */
function continueWithNextPlayer(message) {
  toast(message);
  $('#turn-dialog').close();
  openTurnDialog();
}

function playChosen() {
  const player = analyze(game).player;
  const last = turnChoice.last;
  const total = turnChoice.value + turnChoice.bonus;
  if (!run((g) => playTile(g, turnChoice.value, turnChoice.bonus))) return;
  if (last) {
    $('#turn-dialog').close();
    toast(`${game.players[player].name}: +${total} Punkte`);
    openEndDialog({ winner: player });
    return;
  }
  const next = game.players[analyze(game).player].name;
  continueWithNextPlayer(`${game.players[player].name}: +${total} Punkte. Als Nächstes: ${next}.`);
}

function drawChosen() {
  if (!run((g) => drawTile(g))) return;
  renderTurnDialog();
}

function stuckChosen() {
  const player = analyze(game).player;
  if (!run((g) => stuckTurn(g))) return;
  const next = game.players[analyze(game).player].name;
  continueWithNextPlayer(
    `${game.players[player].name}: nicht legbar, ${MINUS}${STUCK_TOTAL} Punkte. Als Nächstes: ${next}.`,
  );
}

function passChosen() {
  const before = analyze(game).player;
  if (!run((g) => passTurn(g))) return;
  const next = game.players[analyze(game).player].name;
  continueWithNextPlayer(`${game.players[before].name} setzt aus. Als Nächstes: ${next}.`);
}

/* ───────────────────────── Rundenende ───────────────────────── */

/**
 * Öffnet den Dialog zum Rundenende.
 * `preset` = { winner } wenn der Spieler gerade den letzten Stein gelegt hat.
 */
function openEndDialog(preset) {
  if (!analyze(game).open) return;
  endChoice.mode = preset ? 'out' : null;
  endChoice.winner = preset ? preset.winner : null;
  endChoice.points = game.players.map(() => 0);
  endChoice.tiles = game.players.map(() => []);
  endChoice.tilesOpen = new Set();
  endChoice.rows = [];
  renderEndDialog();
  $('#end-dialog').showModal();
}

function renderEndDialog() {
  const outcome = $('#end-outcome');
  outcome.replaceChildren(
    ...game.players.map((player, i) =>
      el(
        'button',
        {
          type: 'button',
          class: 'winner-choice',
          style: playerColor(i),
          'aria-pressed': String(endChoice.mode === 'out' && endChoice.winner === i),
          onclick: () => selectOutcome('out', i),
        },
        el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
        el('span', { class: 'pname', text: `${player.name} hat ausgelegt` }),
      ),
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'option wide',
        'aria-pressed': String(endChoice.mode === 'blocked'),
        onclick: () => selectOutcome('blocked', null),
      },
      el('span', { text: 'Niemand kann mehr legen (Blockade)' }),
    ),
  );
  renderEndRows();
  updateEndSummary();
}

function selectOutcome(mode, winner) {
  endChoice.mode = mode;
  endChoice.winner = winner;
  renderEndDialog();
}

/** Spieler, deren Restpunkte eingegeben werden müssen. */
function endPlayers() {
  return game.players.map((_, i) => i).filter((i) => endChoice.mode === 'blocked' || i !== endChoice.winner);
}

function renderEndRows() {
  const box = $('#end-rows');
  endChoice.rows = [];
  if (!endChoice.mode) {
    box.replaceChildren(el('p', { class: 'hint', text: 'Bitte zuerst festlegen, wie die Runde endet.' }));
    return;
  }
  box.replaceChildren(
    ...endPlayers().map((i) => {
      const node = endRow(i);
      endChoice.rows[i] = node;
      return node;
    }),
  );
}

function refreshEndRow(index) {
  const node = endRow(index);
  if (endChoice.rows[index]) endChoice.rows[index].replaceWith(node);
  endChoice.rows[index] = node;
  updateEndSummary();
}

function addTile(index, value) {
  if (endChoice.tiles[index].length === 0 && endChoice.points[index] > 0) {
    toast('Die Summe wurde durch die Steine ersetzt.');
  }
  endChoice.tiles[index] = [...endChoice.tiles[index], value];
  endChoice.points[index] = tileSum(endChoice.tiles[index]);
  refreshEndRow(index);
}

function removeTile(index, position) {
  endChoice.tiles[index] = endChoice.tiles[index].filter((_, i) => i !== position);
  endChoice.points[index] = tileSum(endChoice.tiles[index]);
  refreshEndRow(index);
}

function clearTiles(index) {
  endChoice.tiles[index] = [];
  endChoice.points[index] = 0;
  refreshEndRow(index);
}

/** Eingabe der Restpunkte eines Spielers: als Summe oder pro Stein. */
function endRow(index) {
  const name = game.players[index].name;
  const tiles = endChoice.tiles[index];
  const usesTiles = tiles.length > 0;
  const open = endChoice.tilesOpen.has(index);

  const input = el('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 0,
    max: MAX_REMAINING,
    step: 1,
    value: String(endChoice.points[index]),
    'aria-label': `Restpunkte von ${name}`,
    class: 'points-input',
    readonly: usesTiles,
  });

  const setValue = (value) => {
    endChoice.points[index] = clampPoints(value);
    input.value = String(endChoice.points[index]);
    updateEndSummary();
  };
  input.addEventListener('input', () => {
    if (input.value === '' || usesTiles) return;
    endChoice.points[index] = clampPoints(input.value);
    updateEndSummary();
  });
  input.addEventListener('change', () => setValue(input.value));
  input.addEventListener('focus', () => input.select());

  const step = (delta) => () => setValue(endChoice.points[index] + delta);

  const toggle = el('button', {
    type: 'button',
    class: 'tile-toggle',
    'aria-expanded': String(open),
    'aria-controls': `tiles-${index}`,
    text: usesTiles ? `Steine (${tiles.length})` : 'Steine erfassen',
    onclick: () => {
      if (open) endChoice.tilesOpen.delete(index);
      else endChoice.tilesOpen.add(index);
      refreshEndRow(index);
    },
  });

  const panel = open
    ? el(
        'div',
        { class: 'tile-panel', id: `tiles-${index}` },
        el('p', { class: 'hint', text: 'Augen jedes Steins antippen (Summe aller drei Seiten):' }),
        el(
          'div',
          { class: 'tile-grid' },
          ...Array.from({ length: MAX_TILE_VALUE + 1 }, (_, value) =>
            el('button', {
              type: 'button',
              class: 'tile-chip',
              text: String(value),
              'aria-label': `Stein mit ${value} Augen hinzufügen`,
              onclick: () => addTile(index, value),
            }),
          ),
        ),
        usesTiles
          ? el(
              'ul',
              { class: 'tile-list', 'aria-label': `Steine von ${name}` },
              ...tiles.map((value, position) =>
                el(
                  'li',
                  {},
                  el('button', {
                    type: 'button',
                    class: 'tile-remove',
                    text: `${value} ✕`,
                    'aria-label': `Stein mit ${value} Augen entfernen`,
                    onclick: () => removeTile(index, position),
                  }),
                ),
              ),
            )
          : el('p', { class: 'hint', text: 'Noch keine Steine erfasst.' }),
        usesTiles
          ? el('button', {
              type: 'button',
              class: 'btn ghost small',
              text: 'Alle Steine entfernen',
              onclick: () => clearTiles(index),
            })
          : null,
      )
    : null;

  return el(
    'div',
    { class: 'remaining-row', style: playerColor(index) },
    el(
      'div',
      { class: 'remaining-head' },
      el(
        'div',
        { class: 'remaining-name' },
        el('span', { class: 'dot', 'aria-hidden': 'true' }),
        el('span', { text: name }),
      ),
      toggle,
    ),
    el(
      'div',
      { class: 'stepper' },
      el('button', { type: 'button', class: 'step', 'aria-label': `${name}: 1 weniger`, text: `${MINUS}1`, onclick: step(-1), disabled: usesTiles }),
      input,
      el('button', { type: 'button', class: 'step', 'aria-label': `${name}: 1 mehr`, text: '+1', onclick: step(1), disabled: usesTiles }),
      el('button', { type: 'button', class: 'step', text: '+5', 'aria-label': `${name}: 5 mehr`, onclick: step(5), disabled: usesTiles }),
      el('button', { type: 'button', class: 'step', text: '+10', 'aria-label': `${name}: 10 mehr`, onclick: step(10), disabled: usesTiles }),
    ),
    usesTiles
      ? el('p', { class: 'hint', text: `Summe aus ${tiles.length} ${tiles.length === 1 ? 'Stein' : 'Steinen'}` })
      : null,
    panel,
  );
}

function updateEndSummary() {
  const summary = $('#end-summary');
  const save = $('#end-save');
  if (!endChoice.mode) {
    summary.textContent = 'Noch nicht festgelegt, wie die Runde endet.';
    save.disabled = true;
    return;
  }
  save.disabled = false;

  if (endChoice.mode === 'out') {
    const winner = endChoice.winner;
    let rest = 0;
    game.players.forEach((_, i) => {
      if (i !== winner) rest += endChoice.points[i];
    });
    summary.textContent =
      `${game.players[winner].name}: +${OUT_BONUS} Bonus + ${rest} Restpunkte der anderen = +${OUT_BONUS + rest}. ` +
      'Die anderen verlieren nichts.';
  } else {
    summary.textContent =
      'Jeder zieht seine Restpunkte ab: ' +
      game.players.map((p, i) => `${p.name} ${MINUS}${endChoice.points[i]}`).join(' · ');
  }
}

function saveEndRound() {
  const winner = endChoice.mode === 'out' ? endChoice.winner : null;
  const remaining = [...endChoice.points];
  if (run((g) => endRound(g, { winner, remaining }))) {
    $('#end-dialog').close();
    const s = analyze(game);
    if (s.finished) {
      toast(`${game.players[s.winner].name} gewinnt das Spiel!`);
    } else {
      toast('Runde beendet.');
    }
  }
}

/* ───────────────────────── Ereignisse ───────────────────────── */

function describeLastEvent(event) {
  switch (event.type) {
    case 'round':
      return 'Der Rundenstart';
    case 'draw':
      return 'Der gezogene Stein';
    case 'pass':
      return 'Das Aussetzen';
    case 'stuck':
      return 'Der nicht legbare Zug';
    case 'play':
      return `Der Stein mit ${event.value + event.bonus} Punkten`;
    case 'end':
      return 'Das Rundenende';
    default:
      return 'Die letzte Aktion';
  }
}

function bindEvents() {
  for (const radio of $$('input[name=count]')) {
    radio.addEventListener('change', () => {
      draft.count = Number(radio.value);
      renderNameFields();
    });
  }

  $('#name-fields').addEventListener('input', (event) => {
    const input = event.target;
    draft.names[Number(input.dataset.idx)] = input.value;
  });

  $('#target-select').addEventListener('change', (event) => {
    const value = event.target.value;
    draft.target = value === 'none' ? null : Number(value);
  });

  $('#setup-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (game && game.events.length > 0) {
      const ok = await confirmDialog({
        title: 'Laufendes Spiel ersetzen?',
        text: `Das aktuelle Spiel mit ${analyze(game).rounds.length} Runde(n) wird gelöscht.`,
        okLabel: 'Ersetzen',
        danger: true,
      });
      if (!ok) return;
    }
    const names = Array.from({ length: draft.count }, (_, i) =>
      cleanName(draft.names[i], `Spieler ${i + 1}`),
    );
    game = createGame({ names, target: draft.target });
    saveGame();
    render();
    showScreen('game');
    openStartDialog();
  });

  $('#back-to-game').addEventListener('click', () => {
    render();
    showScreen('game');
  });


  $('#end-save').addEventListener('click', saveEndRound);

  for (const button of $$('[data-close]')) {
    button.addEventListener('click', () => button.closest('dialog').close());
  }

  $('#undo-btn').addEventListener('click', async () => {
    const last = game.events[game.events.length - 1];
    if (!last) return;
    const ok = await confirmDialog({
      title: 'Letzte Aktion zurücknehmen?',
      text: `${describeLastEvent(last)} wird rückgängig gemacht.`,
      okLabel: 'Zurücknehmen',
      danger: true,
    });
    if (ok && run(undoLast)) toast('Letzte Aktion zurückgenommen.');
  });

  $('#new-btn').addEventListener('click', () => openSetup());
  $('#banner-new').addEventListener('click', () => openSetup());

  $('#banner-continue').addEventListener('click', () => {
    if (run((g) => withTarget(g, null))) toast('Ohne Ziel weiterspielen. Beende das Spiel, wenn ihr fertig seid.');
  });
}

/* ───────────────────────── Start ───────────────────────── */

function init() {
  buildTargetOptions();
  bindEvents();

  if (game) {
    render();
    showScreen('game');
  } else {
    draft.count = MIN_PLAYERS;
    draft.target = DEFAULT_TARGET;
    openSetup();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* Offline-Betrieb ist optional. Die App funktioniert auch ohne Service Worker. */
    });
  }
}

init();
