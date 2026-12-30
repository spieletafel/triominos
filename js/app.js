import {
  DEFAULT_TARGET,
  MAX_REMAINING,
  MAX_TILE_VALUE,
  TARGET_OPTIONS,
  tileSum,
  addRound,
  cleanName,
  clampPoints,
  createGame,
  gameWinner,
  leaderIndices,
  rankings,
  roundEffect,
  scores,
  undoLastRound,
  withTarget,
  MIN_PLAYERS,
  MAX_PLAYERS,
} from './scoring.js';

const STORAGE_KEY = 'triominos-zaehler:v1';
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

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2600);
}

/* ───────────────────────── Speicher ───────────────────────── */

function isStoredGame(data) {
  return (
    data &&
    Array.isArray(data.players) &&
    data.players.length >= MIN_PLAYERS &&
    data.players.length <= MAX_PLAYERS &&
    Array.isArray(data.rounds) &&
    data.rounds.every((r) => Number.isInteger(r.winner) && Array.isArray(r.remaining))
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

/** Eingaben im Einstellungsformular. Bleiben erhalten, auch wenn die Spieleranzahl wechselt. */
const draft = { count: MIN_PLAYERS, names: [], target: DEFAULT_TARGET, deductOwn: false };

/** Zustand des Dialogs „Runde eintragen“. */
let roundWinner = null;
let roundPoints = [];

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
  $('#deduct').checked = draft.deductOwn;
  renderNameFields();
}

function openSetup() {
  if (game) {
    draft.count = game.players.length;
    draft.names = game.players.map((p) => p.name);
    draft.target = game.target;
    draft.deductOwn = game.deductOwn;
  }
  syncSetupForm();
  $('#back-to-game').hidden = !game;
  showScreen('setup');
}

/* ───────────────────────── Spielstand anzeigen ───────────────────────── */

function renderGame() {
  const totals = scores(game);
  const winner = gameWinner(game);
  const leaders = leaderIndices(totals);
  const ranks = rankings(totals);

  $('#game-meta').textContent = [
    `Runde ${game.rounds.length + 1}`,
    game.target === null ? 'ohne Ziel' : `Ziel: ${game.target} Punkte`,
    game.deductOwn ? 'eigene Restpunkte abziehen' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const banner = $('#banner');
  banner.hidden = winner === null;
  if (winner !== null) {
    $('#banner-title').textContent = `${game.players[winner].name} gewinnt mit ${totals[winner]} Punkten!`;
  }

  $('#scoreboard').replaceChildren(
    ...game.players.map((player, i) => {
      const score = totals[i];
      const isWinner = winner === i;
      const isLeader = leaders.includes(i);
      const badge = isWinner ? 'Sieger' : isLeader && winner === null ? 'Führt' : null;
      const target = game.target;
      const percent = target ? Math.max(0, Math.min(100, (score / target) * 100)) : 0;
      const status =
        target === null
          ? game.rounds.length
            ? `Platz ${ranks[i]}`
            : 'Noch keine Runde'
          : `Platz ${ranks[i]} · noch ${Math.max(0, target - score)} bis ${target}`;

      return el(
        'article',
        {
          class: `player-card${isWinner || isLeader ? ' is-leader' : ''}`,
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

  $('#undo-btn').disabled = game.rounds.length === 0;
  renderHistory();
}

function renderHistory() {
  $('#round-count').textContent = String(game.rounds.length);
  const items = game.rounds
    .map((round, index) => ({ round, number: index + 1 }))
    .reverse()
    .map(({ round, number }) => {
      const { deltas, gain } = roundEffect(game, round);
      const winnerName = game.players[round.winner].name;
      return el(
        'li',
        {},
        el('p', { class: 'round-title', text: `Runde ${number} · ${winnerName} +${gain}` }),
        el('p', {
          class: 'round-detail',
          text: game.players.map((p, i) => `${p.name} ${signed(deltas[i])}`).join(' · '),
        }),
      );
    });

  $('#history-list').replaceChildren(
    ...(items.length ? items : [el('li', { class: 'empty', text: 'Noch keine Runde gespielt.' })]),
  );
}

/* ───────────────────────── Runde eintragen ───────────────────────── */

function renderWinnerChoices() {
  $('#winner-choices').replaceChildren(
    ...game.players.map((player, i) =>
      el(
        'button',
        {
          type: 'button',
          class: 'winner-choice',
          style: playerColor(i),
          'aria-pressed': 'false',
          onclick: () => selectWinner(i),
        },
        el('span', { class: 'avatar', 'aria-hidden': 'true', text: initial(player.name) }),
        el('span', { class: 'pname', text: player.name }),
      ),
    ),
  );
}

function markWinnerChoice() {
  $$('.winner-choice').forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === roundWinner));
  });
}

function selectWinner(index) {
  roundWinner = index;
  markWinnerChoice();
  renderRemainingFields();
  updateRoundSummary();
}

/*
 * Restpunkte pro Spieler können auf zwei Wegen erfasst werden:
 *  - als Summe (Zahl eingeben oder mit +1/+5/+10 erhöhen)
 *  - pro Stein: jeder Stein wird mit seiner Augensumme (0 bis 18) hinzugefügt.
 *    Die Summe der Steine ersetzt dann den Wert und ist nicht mehr direkt änderbar.
 */
let roundTiles = [];
let tilesOpen = new Set();
let rowNodes = [];

function setTilesOpen(index, open) {
  if (open) tilesOpen.add(index);
  else tilesOpen.delete(index);
}

function refreshRow(index) {
  const node = remainingRow(index);
  if (rowNodes[index]) rowNodes[index].replaceWith(node);
  rowNodes[index] = node;
  updateRoundSummary();
}

function addTile(index, value) {
  if (roundTiles[index].length === 0 && roundPoints[index] > 0) {
    toast('Die Summe wurde durch die Steine ersetzt.');
  }
  roundTiles[index] = [...roundTiles[index], value];
  roundPoints[index] = tileSum(roundTiles[index]);
  refreshRow(index);
}

function removeTile(index, position) {
  roundTiles[index] = roundTiles[index].filter((_, i) => i !== position);
  roundPoints[index] = tileSum(roundTiles[index]);
  refreshRow(index);
}

function clearTiles(index) {
  roundTiles[index] = [];
  roundPoints[index] = 0;
  refreshRow(index);
}

function tileEntry(index) {
  const name = game.players[index].name;
  const tiles = roundTiles[index];
  const open = tilesOpen.has(index);
  const count = tiles.length;

  const toggle = el('button', {
    type: 'button',
    class: 'tile-toggle',
    'aria-expanded': String(open),
    'aria-controls': `tiles-${index}`,
    text: count ? `Steine (${count})` : 'Steine erfassen',
    onclick: () => {
      setTilesOpen(index, !open);
      refreshRow(index);
    },
  });

  const panel = open
    ? el(
        'div',
        { class: 'tile-panel', id: `tiles-${index}` },
        el('p', { class: 'hint', text: 'Augen des Steins antippen (Summe aller drei Seiten):' }),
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
        count === 0
          ? el('p', { class: 'hint', text: 'Noch keine Steine erfasst.' })
          : el(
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
            ),
        count > 0
          ? el('button', {
              type: 'button',
              class: 'btn ghost small',
              text: 'Alle Steine entfernen',
              onclick: () => clearTiles(index),
            })
          : null,
      )
    : null;

  return { toggle, panel, count };
}

function remainingRow(index) {
  const name = game.players[index].name;
  const usesTiles = roundTiles[index].length > 0;
  const input = el('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 0,
    max: MAX_REMAINING,
    step: 1,
    value: String(roundPoints[index]),
    'aria-label': `Restpunkte von ${name}`,
    class: 'points-input',
    readonly: usesTiles,
  });

  const setValue = (value) => {
    roundPoints[index] = clampPoints(value);
    input.value = String(roundPoints[index]);
    updateRoundSummary();
  };
  input.addEventListener('input', () => {
    if (input.value === '') return;
    roundPoints[index] = clampPoints(input.value);
    updateRoundSummary();
  });
  input.addEventListener('change', () => setValue(input.value));
  input.addEventListener('focus', () => input.select());

  const step = (delta) => () => setValue(roundPoints[index] + delta);
  const { toggle, panel, count } = tileEntry(index);

  return el(
    'div',
    { class: 'remaining-row', style: playerColor(index) },
    el(
      'div',
      { class: 'remaining-head' },
      el('div', { class: 'remaining-name' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', { text: name })),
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
      ? el('p', { class: 'hint', text: `Summe aus ${count} ${count === 1 ? 'Stein' : 'Steinen'}` })
      : null,
    panel,
  );
}

function renderRemainingFields() {
  const box = $('#remaining-fields');
  if (roundWinner === null) {
    rowNodes = [];
    box.replaceChildren(el('p', { class: 'hint', text: 'Tippe oben auf den Gewinner der Runde.' }));
    return;
  }
  rowNodes = [];
  const rows = game.players.flatMap((_, i) => {
    if (i === roundWinner) return [];
    const node = remainingRow(i);
    rowNodes[i] = node;
    return [node];
  });
  box.replaceChildren(...rows);
}

function updateRoundSummary() {
  const summary = $('#round-summary');
  const save = $('#save-round');
  if (roundWinner === null) {
    summary.textContent = 'Noch kein Gewinner ausgewählt.';
    save.disabled = true;
    return;
  }
  const remaining = roundPoints.map((value, i) => (i === roundWinner ? 0 : value));
  const { deltas } = roundEffect(game, { winner: roundWinner, remaining });
  summary.textContent =
    'Ergebnis: ' + game.players.map((p, i) => `${p.name} ${signed(deltas[i])}`).join(' · ');
  save.disabled = false;
}

function openRoundDialog() {
  roundWinner = null;
  roundPoints = game.players.map(() => 0);
  roundTiles = game.players.map(() => []);
  tilesOpen = new Set();
  rowNodes = [];
  renderWinnerChoices();
  renderRemainingFields();
  updateRoundSummary();
  $('#round-dialog').showModal();
}

function saveRound(event) {
  event.preventDefault();
  if (roundWinner === null) return;

  const winnerName = game.players[roundWinner].name;
  game = addRound(game, roundWinner, roundPoints);
  const last = game.rounds[game.rounds.length - 1];
  const { gain } = roundEffect(game, last);
  saveGame();
  $('#round-dialog').close();
  renderGame();

  const over = gameWinner(game);
  toast(
    over === null
      ? `Runde gespeichert: ${winnerName} +${gain}`
      : `${game.players[over].name} hat das Spiel gewonnen!`,
  );
}

/* ───────────────────────── Ereignisse ───────────────────────── */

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

  $('#deduct').addEventListener('change', (event) => {
    draft.deductOwn = event.target.checked;
  });

  $('#setup-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (game && game.rounds.length > 0) {
      const ok = await confirmDialog({
        title: 'Laufendes Spiel ersetzen?',
        text: `Das aktuelle Spiel mit ${game.rounds.length} Runde${game.rounds.length === 1 ? '' : 'n'} wird gelöscht.`,
        okLabel: 'Ersetzen',
        danger: true,
      });
      if (!ok) return;
    }
    const names = Array.from({ length: draft.count }, (_, i) =>
      cleanName(draft.names[i], `Spieler ${i + 1}`),
    );
    game = createGame({ names, target: draft.target, deductOwn: draft.deductOwn });
    saveGame();
    renderGame();
    showScreen('game');
    toast('Viel Erfolg!');
  });

  $('#back-to-game').addEventListener('click', () => {
    renderGame();
    showScreen('game');
  });

  $('#round-btn').addEventListener('click', openRoundDialog);

  $('#round-form').addEventListener('submit', saveRound);

  for (const button of $$('[data-close]')) {
    button.addEventListener('click', () => button.closest('dialog').close());
  }

  $('#undo-btn').addEventListener('click', async () => {
    const last = game.rounds[game.rounds.length - 1];
    if (!last) return;
    const ok = await confirmDialog({
      title: 'Letzte Runde entfernen?',
      text: `Die Runde mit dem Gewinner ${game.players[last.winner].name} wird gelöscht. Die Punkte werden zurückgenommen.`,
      okLabel: 'Entfernen',
      danger: true,
    });
    if (!ok) return;
    game = undoLastRound(game);
    saveGame();
    renderGame();
    toast('Letzte Runde entfernt.');
  });

  $('#new-btn').addEventListener('click', () => openSetup());
  $('#banner-new').addEventListener('click', () => openSetup());

  $('#banner-continue').addEventListener('click', () => {
    game = withTarget(game, null);
    saveGame();
    renderGame();
    toast('Ohne Ziel weiterspielen. Beende das Spiel, wenn ihr fertig seid.');
  });
}

/* ───────────────────────── Start ───────────────────────── */

function init() {
  buildTargetOptions();
  bindEvents();

  if (game) {
    renderGame();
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
