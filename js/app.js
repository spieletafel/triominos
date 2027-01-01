import {
  BONUS_OPTIONS,
  DEFAULT_SET,
  DEFAULT_TARGET,
  DRAW_PENALTY,
  MAX_DRAWS,
  MAX_PLAYERS,
  MAX_REMAINING,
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
  gameSet,
  passTurn,
  playTile,
  rankings,
  startRound,
  stuckTurn,
  tileSum,
  undoLast,
  withTarget,
} from './scoring.js';
import { createKeepAwake } from './keep-awake.js';

const keepAwake = createKeepAwake({ onChange: () => updateKeepAwakeButton() });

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

/**
 * Kurze Rückmeldung. `tone`: 'good' (Punkte), 'warn' (Strafe, Fehler), 'info'.
 * Längere Texte bleiben länger stehen. Die Meldung blockiert keine Klicks.
 */
function toast(message, { tone = 'info' } = {}) {
  const node = $('#toast');
  node.textContent = message;
  node.className = `toast show is-${tone}`;
  clearTimeout(toast.timer);
  const duration = Math.min(5000, Math.max(2500, message.length * 55));
  toast.timer = setTimeout(() => node.classList.remove('show'), duration);
  if (tone === 'good' && 'vibrate' in navigator) navigator.vibrate(12);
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
    toast('Speichern nicht möglich. Der Browser-Speicher ist voll oder deaktiviert.', { tone: 'warn' });
  }
}

/* ───────────────────────── Zustand ───────────────────────── */

let game = loadGame();

/** Eingaben im Einstellungsformular. */
const draft = { count: MIN_PLAYERS, names: [], target: DEFAULT_TARGET, set: DEFAULT_SET };

/** Auswahl im Zug (Augen, Bonus, letzter Stein). */
const turnChoice = { value: null, bonus: 0, last: false };

/** Auswahl im Rundenende. */
const endChoice = {
  mode: null, // 'out' | 'blocked' | null
  winner: null,
  points: [],
  tiles: [],
  tilesOpen: new Set(),
  rows: [],
};

/** Zeigt den Rundenende-Bereich anstelle des Zugs. */
let endOpen = false;

/** Nur während eines Ziehens true: dann spielt die Anzeige die Animation ab. */
let drawFlash = false;

function resetTurnChoice() {
  turnChoice.value = null;
  turnChoice.bonus = 0;
  turnChoice.last = false;
}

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
    toast(error.message, { tone: 'warn' });
    return false;
  }
}

/* ───────────────────────── Bestätigungsdialog ───────────────────────── */

/** Nur für Aktionen, die etwas löschen (Spiel ersetzen, Zurücknehmen). */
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

/** Hinweis, wenn der Vorrat mangels bekannter Startzahl nicht angezeigt werden kann. */
function setupNote() {
  if (draft.set === 'large') {
    return 'Für den großen Steinsatz ist die Startzahl noch nicht festgelegt. Der Vorrat wird deshalb nicht angezeigt.';
  }
  if (draft.count >= 5) {
    return 'Für 5 oder 6 Spieler ist die Startzahl im Standardsatz nicht festgelegt. Der Vorrat wird deshalb nicht angezeigt.';
  }
  return '';
}

function syncSetupForm() {
  for (const radio of $$('input[name=count]')) {
    radio.checked = Number(radio.value) === draft.count;
  }
  for (const radio of $$('input[name=set]')) {
    radio.checked = radio.value === draft.set;
  }
  $('#set-note').textContent = setupNote();
  $('#target-select').value = draft.target === null ? 'none' : String(draft.target);
  renderNameFields();
}

function openSetup() {
  if (game) {
    draft.count = game.players.length;
    draft.names = game.players.map((p) => p.name);
    draft.target = game.target;
    draft.set = game.set ?? DEFAULT_SET;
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
    `${gameSet(game).tiles} Steine`,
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
  const ranks = rankings(totals);
  const target = game.target;

  $('#scoreboard').replaceChildren(
    ...game.players.map((player, i) => {
      const score = totals[i];
      const isWinner = s.winner === i;
      const isTurn = s.open && s.player === i;
      // Rahmen und Plakette zeigen nur den aktiven Spieler (bzw. den Sieger am Ende)
      // Am Zug wird als Symbol gezeigt, der Sieger als Plakette mit Text
      const badge = isWinner ? 'Sieger' : null;
      const percent = target ? Math.max(0, Math.min(100, (score / target) * 100)) : 0;
      const remaining = target === null ? null : Math.max(0, target - score);
      // Handy: ausführlich, Desktop und Tablet: kurz (Rest in Punkten)
      const status = remaining === null
        ? { long: `Platz ${ranks[i]}`, short: `Platz ${ranks[i]}` }
        : { long: `Platz ${ranks[i]} · noch ${remaining} bis ${target}`, short: `Platz ${ranks[i]} · ${remaining}` };

      return el(
        'article',
        {
          class: `player-card${isWinner ? ' is-winner' : ''}${isTurn ? ' is-turn' : ''}`,
          style: playerColor(i),
          'aria-label': `${player.name}: ${score} Punkte`,
        },
        el(
          'div',
          { class: 'player-head' },
          el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
          el('h2', { class: 'pname', text: player.name }),
          isTurn && !isWinner
            ? el('span', { class: 'turn-mark', text: '▶', role: 'img', 'aria-label': 'Am Zug', title: 'Am Zug' })
            : badge
              ? el('span', { class: 'lead-badge', text: badge })
              : null,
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
        el('p', { class: 'sub' },
          el('span', { class: 'status-long', text: status.long }),
          el('span', { class: 'status-short', text: status.short })),
      );
    }),
  );
}

/**
 * Aktionsbereich unter dem Spielstand. Er zeigt immer genau eines:
 * Startspieler (keine offene Runde), Zug (offene Runde) oder Rundenende.
 */
function renderRoundPanel(s) {
  const panel = $('#round-panel');
  panel.hidden = s.finished;
  if (s.finished) {
    panel.replaceChildren();
    return;
  }
  if (!s.open) {
    endOpen = false;
    panel.classList.remove('is-turn');
    panel.style.removeProperty('--c');
    panel.replaceChildren(startPanel(s));
    return;
  }
  // Der Zug-Bereich trägt die Farbe des aktiven Spielers, auch Rahmen und Knöpfe.
  const onTurn = !endOpen;
  panel.classList.toggle('is-turn', onTurn);
  if (onTurn) panel.style.setProperty('--c', `var(--p${s.player})`);
  else panel.style.removeProperty('--c');
  panel.replaceChildren(endOpen ? endPanel(s) : turnPanel(s));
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

function startPanel(s) {
  return el(
    'div',
    { class: 'panel-body' },
    el('p', { class: 'eyebrow', text: s.roundCount ? `Runde ${s.roundCount} beendet` : 'Neues Spiel' }),
    el('h2', { class: 'panel-title', text: `Wer beginnt Runde ${s.roundCount + 1}?` }),
    el(
      'div',
      { class: 'winner-grid' },
      ...game.players.map((player, i) =>
        el(
          'button',
          {
            type: 'button',
            class: 'winner-choice',
            style: playerColor(i),
            onclick: () => {
              if (run((g) => startRound(g, i))) toast(`Runde ${analyze(game).roundCount} beginnt. ${player.name} ist am Zug.`);
            },
          },
          el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
          el('span', { class: 'pname', text: player.name }),
        ),
      ),
    ),
  );
}

/* ───────────────────────── Zug ───────────────────────── */

function turnPanel(s) {
  const name = game.players[s.player].name;
  const values = Array.from({ length: gameSet(game).maxValue + 1 }, (_, v) => v);
  const canDraw = (s.stock === null || s.stock > 0) && s.drawsInTurn < MAX_DRAWS;
  const canStuck = s.drawsInTurn >= MAX_DRAWS;
  const canPass = s.stock === null || s.stock === 0;
  const total = turnChoice.value === null ? null : turnChoice.value + turnChoice.bonus;
  const projected = total === null ? null : s.scores[s.player] + total;

  return el(
    'div',
    { class: 'panel-body', style: playerColor(s.player) },
    el('h2', { class: 'panel-title turn-name', text: `Zug von ${name}` }),
    drawStat(s),

    el(
      'div',
      { class: 'value-area' },
    el(
      'fieldset',
      { class: 'field tile-field' },
      el('legend', { text: 'Augensumme der drei Seiten' }),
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
              render();
            },
          }),
        ),
      ),
    ),

    el(
      'fieldset',
      { class: 'field bonus-field' },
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
              'data-bonus': String(bonus.value),
              'aria-label': bonus.value ? `${bonus.label}, +${bonus.value}` : 'Kein Bonus',
              'aria-pressed': String(turnChoice.bonus === bonus.value),
              onclick: () => {
                // Erneutes Antippen nimmt den Bonus wieder weg
                turnChoice.bonus = turnChoice.bonus === bonus.value ? 0 : bonus.value;
                render();
              },
            },
            el('span', { class: 'long', text: bonus.label }),
            el('span', { class: 'short', text: bonus.short }),
            el('strong', { text: bonus.value ? `+${bonus.value}` : '0' }),
          ),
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
      el('span', { text: 'Letzter Stein (Runde endet)' }),
    ),

    el(
      'div',
      { class: 'panel-foot' },
      el('button', {
        type: 'button',
        class: 'btn primary big',
        text: total === null ? 'Stein legen' : `Stein legen (+${total})`,
        disabled: turnChoice.value === null,
        onclick: playChosen,
      }),
    ),

    el('p', { class: 'section-title phone-hide', text: 'Oder nicht legen' }),
    el(
      'div',
      { class: 'action-grid' },
      el('button', {
        type: 'button',
        class: 'btn ghost',
        text: `Stein ziehen (${MINUS}${DRAW_PENALTY})`,
        disabled: !canDraw,
        onclick: drawChosen,
      }),
      canStuck
        ? el('button', {
            type: 'button',
            class: 'btn danger',
            text: `Nicht legbar (${MINUS}${STUCK_PENALTY})`,
            onclick: stuckChosen,
          })
        : null,
      canPass
        ? el('button', { type: 'button', class: 'btn ghost', text: 'Aussetzen (Vorrat leer)', onclick: passChosen })
        : null,
      el('button', {
        type: 'button',
        class: 'btn ghost',
        text: 'Runde beenden',
        onclick: () => openEnd(null),
      }),
    ),

    el(
      'p',
      { class: 'rule-note phone-hide' },
      `Jeder gezogene Stein kostet ${DRAW_PENALTY} Punkte. Nach dem dritten Stein darf er noch angelegt werden. Kann er auch dann nicht angelegt werden, kostet der Zug zusätzlich ${STUCK_PENALTY} Punkte.`,
    ),
  );
}

/** Zählt die Steine dieser Runde groß und zeigt, wie viele Ziehungen im Zug schon gemacht sind. */
function drawStat(s) {
  const round = s.rounds[s.rounds.length - 1];
  const drawn = round ? round.drawsTotal : 0;
  const stockText = s.stock === null ? 'Vorrat unbekannt' : `Vorrat ${s.stock}`;
  const flash = drawFlash;
  return el(
    'div',
    { class: flash ? 'draw-stat is-flash' : 'draw-stat' },
    flash ? el('span', { class: 'draw-float', 'aria-hidden': 'true', text: `${MINUS}${DRAW_PENALTY}` }) : null,
    el(
      'div',
      { class: 'draw-count' },
      el('span', { class: flash ? 'big-number is-bump' : 'big-number', text: String(drawn), 'aria-hidden': 'true' }),
      el('span', { class: 'draw-label', text: drawn === 1 ? 'Stein in dieser Runde gezogen' : 'Steine in dieser Runde gezogen' }),
      el('span', { class: 'draw-sub', text: stockText }),
    ),
    el(
      'div',
      { class: 'draw-turn', role: 'img', 'aria-label': `In diesem Zug gezogen: ${s.drawsInTurn} von ${MAX_DRAWS}` },
      el('span', { class: 'draw-label', text: 'Dieser Zug' }),
      el(
        'span',
        { class: 'pips', 'aria-hidden': 'true' },
        ...Array.from({ length: MAX_DRAWS }, (_, i) => {
          const on = i < s.drawsInTurn;
          const fresh = flash && i === s.drawsInTurn - 1;
          return el('span', { class: `pip${on ? ' is-on' : ''}${fresh ? ' is-new' : ''}` });
        }),
      ),
    ),
  );
}

function playChosen() {
  const player = analyze(game).player;
  const last = turnChoice.last;
  const total = turnChoice.value + turnChoice.bonus;
  if (!run((g) => playTile(g, turnChoice.value, turnChoice.bonus))) return;
  resetTurnChoice();
  render();
  if (last) {
    toast(`+${total} für ${game.players[player].name}. Die Runde endet.`, { tone: 'good' });
    openEnd({ winner: player });
    return;
  }
  const next = game.players[analyze(game).player].name;
  toast(`+${total} für ${game.players[player].name}. Weiter mit ${next}.`, { tone: 'good' });
}

function drawChosen() {
  drawFlash = true;
  run((g) => drawTile(g));
  drawFlash = false;
}

function stuckChosen() {
  const player = analyze(game).player;
  if (!run((g) => stuckTurn(g))) return;
  resetTurnChoice();
  render();
  const next = game.players[analyze(game).player].name;
  toast(`${game.players[player].name} nicht legbar: ${MINUS}${STUCK_TOTAL}. Weiter mit ${next}.`, { tone: 'warn' });
}

function passChosen() {
  const before = analyze(game).player;
  if (!run((g) => passTurn(g))) return;
  resetTurnChoice();
  render();
  const next = game.players[analyze(game).player].name;
  toast(`${game.players[before].name} setzt aus. Weiter mit ${next}.`, { tone: 'warn' });
}

/* ───────────────────────── Rundenende ───────────────────────── */

/**
 * Öffnet den Rundenende-Bereich.
 * `preset` = { winner } wenn der Spieler gerade den letzten Stein gelegt hat.
 */
function openEnd(preset) {
  if (!analyze(game).open) return;
  endChoice.mode = preset ? 'out' : null;
  endChoice.winner = preset ? preset.winner : null;
  endChoice.points = game.players.map(() => 0);
  endChoice.tiles = game.players.map(() => []);
  endChoice.tilesOpen = new Set();
  endChoice.rows = [];
  endOpen = true;
  render();
  $('#round-panel h2')?.focus({ preventScroll: true });
}

function cancelEnd() {
  endOpen = false;
  render();
}

function endPanel(s) {
  endChoice.rows = [];
  const outcome = el(
    'div',
    { id: 'end-outcome', class: 'winner-grid' },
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

  const rows = endChoice.mode
    ? el(
        'div',
        { id: 'end-rows', class: 'remaining' },
        ...endPlayers().map((i) => {
          const node = endRow(i);
          endChoice.rows[i] = node;
          return node;
        }),
      )
    : null;

  return el(
    'div',
    { class: 'panel-body' },
    el('p', { class: 'eyebrow', text: `Runde ${s.roundCount} · Ende` }),
    el('h2', { class: 'panel-title', text: 'Wie endet die Runde?', tabindex: '-1' }),
    outcome,
    endChoice.mode
      ? el('p', { class: 'section-title', text: 'Restpunkte auf den Steinen (Augen je Stein)' })
      : el('p', { class: 'hint', text: 'Bitte zuerst festlegen, wie die Runde endet.' }),
    rows,
    el('p', { id: 'end-summary', class: 'summary', 'aria-live': 'polite', text: endSummaryText() }),
    el(
      'div',
      { class: 'panel-foot' },
      el('button', { type: 'button', class: 'btn ghost', text: 'Abbrechen', onclick: cancelEnd }),
      el('button', {
        type: 'button',
        id: 'end-save',
        class: 'btn primary',
        text: 'Runde speichern',
        disabled: !endChoice.mode,
        onclick: saveEndRound,
      }),
    ),
  );
}

function selectOutcome(mode, winner) {
  endChoice.mode = mode;
  endChoice.winner = winner;
  render();
}

/** Spieler, deren Restpunkte eingegeben werden müssen. */
function endPlayers() {
  return game.players.map((_, i) => i).filter((i) => endChoice.mode === 'blocked' || i !== endChoice.winner);
}

function refreshEndRow(index) {
  const node = endRow(index);
  if (endChoice.rows[index]) endChoice.rows[index].replaceWith(node);
  endChoice.rows[index] = node;
  updateEndSummary();
}

function addTile(index, value) {
  if (endChoice.tiles[index].length === 0 && endChoice.points[index] > 0) {
    toast('Summe wird jetzt aus den Steinen berechnet.');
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
          ...Array.from({ length: gameSet(game).maxValue + 1 }, (_, value) =>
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

function endSummaryText() {
  if (!endChoice.mode) return 'Noch nicht festgelegt, wie die Runde endet.';
  if (endChoice.mode === 'out') {
    const winner = endChoice.winner;
    let rest = 0;
    game.players.forEach((_, i) => {
      if (i !== winner) rest += endChoice.points[i];
    });
    return (
      `${game.players[winner].name}: +${OUT_BONUS} Bonus + ${rest} Restpunkte der anderen = +${OUT_BONUS + rest}. ` +
      'Die anderen verlieren nichts.'
    );
  }
  return (
    'Jeder zieht seine Restpunkte ab: ' +
    game.players.map((p, i) => `${p.name} ${MINUS}${endChoice.points[i]}`).join(' · ')
  );
}

function updateEndSummary() {
  const summary = $('#end-summary');
  const save = $('#end-save');
  if (summary) summary.textContent = endSummaryText();
  if (save) save.disabled = !endChoice.mode;
}

function saveEndRound() {
  const winner = endChoice.mode === 'out' ? endChoice.winner : null;
  const remaining = [...endChoice.points];
  if (run((g) => endRound(g, { winner, remaining }))) {
    endOpen = false;
    const s = analyze(game);
    if (s.finished) {
      toast(`${game.players[s.winner].name} gewinnt das Spiel!`, { tone: 'good' });
    } else {
      toast('Runde beendet. Wer beginnt?', { tone: 'good' });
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
      // Mit sechs Spielern braucht man mehr Steine: der große Satz ist dann vorgewählt.
      if (draft.count === 6) draft.set = 'large';
      syncSetupForm();
    });
  }

  for (const radio of $$('input[name=set]')) {
    radio.addEventListener('change', () => {
      draft.set = radio.value;
      $('#set-note').textContent = setupNote();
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
    game = createGame({ names, target: draft.target, set: draft.set });
    endOpen = false;
    resetTurnChoice();
    saveGame();
    render();
    showScreen('game');
  });

  $('#back-to-game').addEventListener('click', () => {
    render();
    showScreen('game');
  });

  $('#keep-awake-btn').addEventListener('click', async () => {
    await keepAwake.toggle();
    updateKeepAwakeButton();
  });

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
    if (run((g) => withTarget(g, null))) toast('Ohne Ziel. Beendet wird das Spiel, wenn ihr fertig seid.');
  });
}

/* ───────────────────────── Start ───────────────────────── */

/** Zeigt, ob der Bildschirm gerade wach gehalten wird oder auf eine Berührung wartet. */
function updateKeepAwakeButton() {
  const btn = $('#keep-awake-btn');
  if (!btn) return;
  const on = keepAwake.wanted;
  // Handy: kurze Fassung, damit die Kopfzeile einzeilig bleibt
  const [long, short] = !on
    ? ['Keine Bildschirmsperre: aus', 'Ohne Sperre: aus']
    : keepAwake.active
      ? ['Keine Bildschirmsperre: an', 'Ohne Sperre: an']
      : ['Keine Bildschirmsperre: tippen', 'Ohne Sperre: tippen'];
  btn.setAttribute('aria-pressed', String(on));
  btn.replaceChildren(
    el('span', { class: 'ka-long', text: long }),
    el('span', { class: 'ka-short', text: short }),
  );
  btn.title = on
    ? 'Der Bildschirm bleibt während des Spiels eingeschaltet.'
    : 'Der Bildschirm kann sich wie üblich abschalten.';
}

function init() {
  buildTargetOptions();
  bindEvents();
  updateKeepAwakeButton();
  keepAwake.start().then(updateKeepAwakeButton);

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
