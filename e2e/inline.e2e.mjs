import { chromium } from 'playwright';

const BASE = process.env.TRIOMINOS_URL ?? 'http://127.0.0.1:8080/index.html';
// Screenshots nur, wenn TRIOMINOS_SHOTS auf ein Verzeichnis zeigt
const SHOTS = process.env.TRIOMINOS_SHOTS ?? null;
const results = [];
const check = (name, ok, extra = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  [' + extra + ']' : ''}`);
};
const scores = async (page) => (await page.locator('.score').allTextContents()).map(Number);
const panel = (page) => page.locator('#round-panel');
const turnName = async (page) => ((await panel(page).locator('.turn-name').count()) ? panel(page).locator('.turn-name').textContent() : null);
const startTitle = async (page) => ((await panel(page).locator('.panel-title', { hasText: 'Wer beginnt' }).count()) ? panel(page).locator('.panel-title').textContent() : null);
const endVisible = (page) => page.isVisible('#end-outcome');
const openDialogs = (page) => page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.id));
const chip = (page, v) => panel(page).locator('.tile-chip', { hasText: new RegExp(`^${v}$`) }).first();
const playBtn = (page) => panel(page).locator('.panel-foot .btn.primary');
const drawBtn = (page) => panel(page).locator('button', { hasText: 'Stein ziehen' });
const bonus = (page, label) => panel(page).locator('.option', { hasText: label });
const action = (page, text) => panel(page).locator('button', { hasText: text });
const settle = (page) => page.waitForTimeout(150);

const errors = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));

await page.goto(BASE);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('#screen-setup:not([hidden])');
await page.selectOption('#target-select', '100');
await page.click('button[type=submit]');
check('Nach Spielstart erscheint die Startwahl im Aktionsbereich', (await startTitle(page)) === 'Wer beginnt Runde 1?');
check('Kein Popup ist offen', (await openDialogs(page)).length === 0, (await openDialogs(page)).join(','));
await panel(page).locator('.winner-choice').nth(1).click();
check('Nach Startwahl ist Spieler 2 sofort am Zug', (await turnName(page)) === 'Zug von Spieler 2');

// Zug 1: 12 + Brücke = 52
await chip(page, 12).click();
await bonus(page, 'Brücke').click();
check('Keine Vorschauzeile mehr über dem Knopf', (await panel(page).locator('.preview').count()) === 0);
check('Knopf nennt die Punkte', (await playBtn(page).textContent()) === 'Stein legen (+52)');
await playBtn(page).click();
await settle(page);
check('Nach dem Legen ist Spieler 1 am Zug', (await turnName(page)) === 'Zug von Spieler 1');
const pressed = await panel(page).locator('[aria-pressed=true]').allTextContents();
check('Nach dem Legen ist keine Augenzahl mehr markiert', (await panel(page).locator('.tile-chip[aria-pressed=true]').count()) === 0);
check('Nur der Standard „Kein Bonus“ bleibt markiert', pressed.length === 1 && pressed[0].includes('Kein Bonus'), JSON.stringify(pressed));
check('Stand: [0, 52]', JSON.stringify(await scores(page)) === '[0,52]', JSON.stringify(await scores(page)));

// Spieler 1 zieht dreimal, legt nicht, „nicht legbar“
await drawBtn(page).click();
check('Beim Ziehen erscheint der Abzug als Animation', (await panel(page).locator('.draw-float').count()) === 1 && (await panel(page).locator('.big-number.is-bump').count()) === 1);
await drawBtn(page).click();
check('Nach zwei Ziehungen bleibt Spieler 1 am Zug', (await turnName(page)) === 'Zug von Spieler 1');
await drawBtn(page).click();
check('Nach drei Ziehungen bleibt Spieler 1 am Zug', (await turnName(page)) === 'Zug von Spieler 1');
check('Zähler zeigt 3 gezogene Steine der Runde', (await panel(page).locator('.big-number').textContent()) === '3');
check('Drei Punkte im Zug gefüllt', (await panel(page).locator('.pip.is-on').count()) === 3);
check('Ziehen ist danach gesperrt', await drawBtn(page).isDisabled());
await action(page, 'Nicht legbar').click();
await settle(page);
check('Nach „nicht legbar“ ist Spieler 2 am Zug', (await turnName(page)) === 'Zug von Spieler 2');
check('Stand: [-25, 52]', JSON.stringify(await scores(page)) === '[-25,52]', JSON.stringify(await scores(page)));

// Spieler 2 legt den letzten Stein (0 Augen) → Rundenende im selben Bereich
await chip(page, 0).click();
await panel(page).locator('.check input').check();
await playBtn(page).click();
await settle(page);
check('Letzter Stein öffnet das Rundenende im Aktionsbereich', await endVisible(page));
check('Keine Dialoge offen', (await openDialogs(page)).length === 0, (await openDialogs(page)).join(','));
await page.locator('#end-outcome .winner-choice').nth(1).click();
check('Rundenende: Spieler 2 hat ausgelegt', (await page.getAttribute('#end-outcome .winner-choice >> nth=1', 'aria-pressed')) === 'true');
check('Nur Spieler 1 muss Restpunkte eintragen', (await page.locator('#end-rows .remaining-row').count()) === 1);
await page.locator('#end-rows .remaining-row >> nth=0 >> .tile-toggle').click();
await page.locator('#end-rows .remaining-row >> nth=0 >> .tile-chip >> text="5"').click();
await page.locator('#end-rows .remaining-row >> nth=0 >> .tile-chip >> text="6"').click();
await page.click('#end-save');
await settle(page);
check('Nach dem Speichern: Startwahl für Runde 2', (await startTitle(page)) === 'Wer beginnt Runde 2?');
check('Stand: [-25, 88]', JSON.stringify(await scores(page)) === '[-25,88]', JSON.stringify(await scores(page)));

// Runde 2: Spieler 1 beginnt, Blockade über das Rundenende
await panel(page).locator('.winner-choice').nth(0).click();
check('Runde 2: Zug von Spieler 1', (await turnName(page)) === 'Zug von Spieler 1');
check('Runde 2 beginnt mit 0 gezogenen Steinen', (await panel(page).locator('.big-number').textContent()) === '0');
await action(page, 'Runde beenden').click();
await settle(page);
await page.locator('#end-outcome .option').click();
await page.locator('#end-rows .remaining-row >> nth=0 >> text=+10').click();
await page.locator('#end-rows .remaining-row >> nth=1 >> text=+5').click();
await page.click('#end-save');
await settle(page);
check('Blockade: [-35, 83]', JSON.stringify(await scores(page)) === '[-35,83]', JSON.stringify(await scores(page)));

// Rückgängig nimmt das Rundenende zurück
await page.click('#undo-btn');
await page.waitForSelector('#confirm-dialog[open]');
await page.click('#confirm-ok');
await settle(page);
check('Rückgängig: Runde 2 läuft wieder, Spieler 1 am Zug', (await turnName(page)) === 'Zug von Spieler 1', JSON.stringify(await scores(page)));
check('Rückgängig: Stand [-25, 88]', JSON.stringify(await scores(page)) === '[-25,88]', JSON.stringify(await scores(page)));

// Abbrechen im Rundenende bringt den Zug zurück
await action(page, 'Runde beenden').click();
await action(page, 'Abbrechen').click();
await settle(page);
check('Abbrechen zeigt wieder den Zug', (await turnName(page)) === 'Zug von Spieler 1' && !(await endVisible(page)));

// Eingabe bleibt beim Spieler, Vorschau erscheint nur mit Augen
check('Ohne Augen ist „Stein legen“ gesperrt', await playBtn(page).isDisabled());

// Großer Bildschirm
await page.setViewportSize({ width: 1440, height: 900 });
await chip(page, 9).click();
await settle(page);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/inline-wide.png` });
check('Große Ansicht: Rechenschritte sichtbar', await page.isVisible('#steps'));
check('Große Ansicht: Aktionsbereich sichtbar', await page.isVisible('#round-panel'));

await page.setViewportSize({ width: 390, height: 844 });
await settle(page);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/inline-mobile.png`, fullPage: true });

// Keine Bildschirmsperre: Schalter wechselt den Zustand (Klick per Skript, weil der Knopf auf dem Setup-Bildschirm verborgen ist)
const keepAwakeState = () => page.evaluate(() => ({ pressed: document.querySelector('#keep-awake-btn').getAttribute('aria-pressed'), text: document.querySelector('#keep-awake-btn').textContent }));
const before = await keepAwakeState();
check('Keine Bildschirmsperre ist standardmäßig an', before.pressed === 'true', before.text);
await page.evaluate(() => document.querySelector('#keep-awake-btn').click());
await page.waitForTimeout(150);
check('Keine Bildschirmsperre lässt sich ausschalten', (await keepAwakeState()).pressed === 'false');
await page.evaluate(() => document.querySelector('#keep-awake-btn').click());
await page.waitForTimeout(150);
check('Keine Bildschirmsperre lässt sich wieder einschalten', (await keepAwakeState()).pressed === 'true');

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} Prüfungen bestanden`);
console.log(errors.length ? 'Browser-Fehler:\n' + errors.join('\n') : 'Keine Browser-Fehler.');
// Fehlercode, sobald eine Prüfung fehlschlägt oder ein Browser-Fehler auftritt (für CI)
if (passed !== results.length || errors.length) process.exitCode = 1;
await browser.close();
