'use strict';
// render(): picks the screen and overlays to draw, plus the menu, entry, controls and confirm screens.
const { clamp, S, fit } = require('./util');
const { Screen } = require('./screen');
const { helpLine, controlsLines } = require('./controls');
const { logRows, drawHud, drawBridge, drawMap, drawLogAndHelp, drawGameOver } = require('./ui');
const { drawSystem } = require('./systemview');
const { drawEncounter } = require('./encounterview');
const { drawSector, drawGalaxy } = require('./starmaps');
const { MAIN_ITEMS, OPTIONS, continueTarget, mainItemEnabled } = require('./menus');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(iso) {
  const d = new Date(iso), p = (n) => String(n).padStart(2, '0');
  return isNaN(d) ? '?' : `${p(d.getDate())} ${MONTHS[d.getMonth()]} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function center(scr, y, text, style) { scr.put(Math.max(0, (scr.w - text.length) >> 1), y, fit(text, scr.w), style); }

function drawBox(scr, x, y, w, h, style) {
  for (let i = 0; i < h; i++) {
    const edge = i === 0 || i === h - 1;
    scr.put(x, y + i, edge ? '+' + '-'.repeat(w - 2) + '+' : '|' + ' '.repeat(w - 2) + '|', style);
  }
}

function drawFooter(scr, ctx, msg) {
  if (msg) scr.put(1, scr.h - 2, fit(msg.text, scr.w - 2), msg.style);
  scr.put(1, scr.h - 1, fit(helpLine(ctx), scr.w - 2), S.bcyan);
}

function drawTitle(scr) {
  center(scr, 2, 'V O I D W R I G H T', S.bold + S.bcyan);
  center(scr, 3, 'an ASCII starship prototype', S.gray);
}

function drawMainMenu(scr, state) {
  const m = state.menu, x = (scr.w >> 1) - 14;
  drawTitle(scr);
  MAIN_ITEMS.forEach((item, i) => {
    const en = mainItemEnabled(state, i), sel = m.sel === i;
    let label = item;
    if (i === 0 && en) { const c = continueTarget(state).meta; label += `   (Capt. ${c.captain.name} - ${c.name})`; }
    scr.put(x, 7 + i * 2, sel ? '>' : ' ', S.bcyan);
    scr.put(x + 2, 7 + i * 2, fit(label, scr.w - x - 3), (sel ? S.inv : '') + (en ? S.bwhite : S.gray));
  });
  drawFooter(scr, 'menu', m.msg);
}

function universeRow(u) {
  if (u.error) return [`${fit(u.folder, 18)} -- unreadable --`, S.bred];
  const m = u.meta, c = m.captain;
  const who = c ? `Capt. ${c.name}` : 'no living captain';
  const stats = c ? `${c.credits}cr Hull ${c.hull}` : `${m.lost} captain${m.lost === 1 ? '' : 's'} lost`;
  return [`${fit(m.name, 18)} ${fit(who, 20)} ${fit(stats, 15)} Saved ${fmtDate(m.savedAt)}`, c ? S.white : S.gray];
}

function drawUniverseList(scr, state) {
  const m = state.menu, list = m.universes, n = list.length;
  scr.put(2, 1, 'LOAD UNIVERSE', S.bold + S.bwhite);
  if (n) scr.put(scr.w - 12, 1, `${m.listSel + 1}/${n}`.padStart(10), S.gray);
  if (!n) scr.put(4, 4, 'No universes yet. Start one with New Universe.', S.gray);
  const top0 = 3, rows = scr.h - 6;
  const top = clamp(m.listSel - (rows >> 1), 0, Math.max(0, n - rows));
  for (let r = 0; r < rows && top + r < n; r++) {
    const i = top + r, sel = i === m.listSel, [text, sty] = universeRow(list[i]);
    scr.put(1, top0 + r, sel ? '>' : ' ', S.bcyan);
    scr.put(3, top0 + r, fit(text, scr.w - 4), (sel ? S.inv : '') + sty);
  }
  drawFooter(scr, 'universes', m.msg);
}

function drawEntry(scr, state) {
  const e = state.entry, x = (scr.w >> 1) - 20;
  drawTitle(scr);
  scr.put(x, 6, e.title, S.bold + S.bwhite);
  scr.put(x, 7, fit(e.intro, scr.w - x - 1), S.gray);
  e.steps.forEach((s, i) => {
    if (i > e.step) return;
    const cur = i === e.step;
    scr.put(x, 9 + i * 2, `${s.label}:`.padEnd(15), cur ? S.bcyan : S.gray);
    const shown = s.choices ? (cur ? `< ${s.choices[s.value]} >` : s.choices[s.value]) : s.value + (cur ? '_' : '');
    scr.put(x + 15, 9 + i * 2, shown, cur ? S.bold + S.bwhite : S.white);
  });
  drawFooter(scr, 'entry', e.msg ? { text: e.msg, style: S.byellow } : null);
}

function drawControls(scr, state) {
  const lines = controlsLines(), rows = scr.h - 4;
  const top = Math.min(state.controls.scroll, Math.max(0, lines.length - rows));
  scr.put(2, 1, 'CONTROLS', S.bold + S.bwhite);
  if (lines.length > rows) scr.put(scr.w - 20, 1, `lines ${top + 1}-${Math.min(lines.length, top + rows)}/${lines.length}`, S.gray);
  for (let r = 0; r < rows && top + r < lines.length; r++) {
    const l = lines[top + r];
    scr.put(2, 3 + r, fit(l.text, scr.w - 3), l.style);
  }
  drawFooter(scr, 'controls', null);
}

function drawOptions(scr, state) {
  const o = state.ui.options, bw = 40, bh = OPTIONS.length + 4, bx = (scr.w - bw) >> 1, by = Math.max(2, (scr.h - bh) >> 1);
  drawBox(scr, bx, by, bw, bh, S.bcyan);
  scr.put(bx + 3, by, ' OPTIONS ', S.bold + S.bcyan);
  OPTIONS.forEach((item, i) => {
    const sel = o.sel === i;
    const label = item === 'Autosave on dock' ? `${item}:  ${state.settings.autosaveOnDock ? 'ON' : 'OFF'}` : item;
    scr.put(bx + 2, by + 2 + i, sel ? '>' : ' ', S.bcyan);
    scr.put(bx + 4, by + 2 + i, fit(label, bw - 6), (sel ? S.inv : '') + S.bwhite);
  });
}

function drawConfirm(scr, state) {
  const c = state.confirm, bw = Math.min(scr.w - 4, Math.max(30, c.text.length + 6)), bx = (scr.w - bw) >> 1, by = (scr.h >> 1) - 3;
  drawBox(scr, bx, by, bw, 6, S.byellow);
  scr.put(bx + 3, by + 2, fit(c.text, bw - 6), S.bold + S.bwhite);
  scr.put(bx + 3, by + 3, 'Y: yes    N: no', S.byellow);
}

function drawGame(scr, state) {
  const { game, ui } = state;
  if (!ui.cursor) ui.cursor = { x: game.ship.x, y: game.ship.y };
  drawHud(scr, game, ui);
  const top = 2, bottom = scr.h - 3 - logRows(scr.h);
  if (ui.view === 'map') drawMap(scr, game, ui, top, bottom);
  else if (ui.view === 'system') drawSystem(scr, game, ui, top, bottom);
  else if (ui.view === 'sector') drawSector(scr, game, ui, top, bottom);
  else if (ui.view === 'galaxy') drawGalaxy(scr, game, ui, top, bottom);
  else drawBridge(scr, game, ui, top, bottom);
  drawLogAndHelp(scr, state);
  if (game.encounter) drawEncounter(scr, game);
  if (game.over) drawGameOver(scr, state);
  if (ui.options) drawOptions(scr, state);
}

function render(state, w, h) {
  const scr = new Screen(w, h);
  if (w < 80 || h < 24) { scr.put(0, 0, `Terminal is ${w}x${h}. Please enlarge to at least 80x24.`, S.byellow); return scr; }
  if (state.controls) drawControls(scr, state);
  else if (state.entry) drawEntry(scr, state);
  else if (state.screen === 'menu') (state.menu.page === 'main' ? drawMainMenu : drawUniverseList)(scr, state);
  else drawGame(scr, state);
  if (state.confirm) drawConfirm(scr, state);
  return scr;
}

module.exports = { render };
