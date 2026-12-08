'use strict';
// Keys -> actions, per screen, overlay, view and mode.
const { clamp, S } = require('./util');
const { SLOTS, CATALOG, shipStats } = require('./catalog');
const { MW, MH, T, idx } = require('./galaxy');
const { captainOf, log, poiAt, addWaypoint, engage, allStop, dock, install, bodyKnowledge, sectorState } = require('./sim');
const { refuel, repair, upgrade, marketRows } = require('./stations');
const { jumpInfo, jump, emergencyTow } = require('./travel');
const { findSector } = require('./world');
const { startEncounter, choose, closeEncounter } = require('./anomalies');
const { sectorSystemAt } = require('./starmaps');
const { saveSettings, listUniverses, deleteUniverse } = require('./saves');
const { controlsLines } = require('./controls');
const { swapOptions } = require('./ui');
const { moveSystemSel, selectedTarget } = require('./systemview');
const { MAIN_ITEMS, OPTIONS, NAME_MAX, openMainMenu, continueTarget, mainItemEnabled, doSave,
  startNewUniverse, recruitCaptain, playUniverse } = require('./menus');

const isEnter = (n) => n === 'return' || n === 'enter';

function handleKey(state, str, key) {
  key = key || {};
  if (state.confirm) return handleConfirm(state, str, key);
  if (state.entry) return handleEntry(state, str, key);
  if (state.controls) return handleControls(state, str, key);
  if (state.screen === 'menu') return handleMenu(state, str, key);
  return handleGameKey(state, str, key);
}

function handleConfirm(state, str, key) {
  const c = state.confirm, name = key.name || str;
  if (name === 'y') { state.confirm = null; return c.onYes(); }
  if (name === 'n' || name === 'escape') { state.confirm = null; return c.onNo ? c.onNo() : undefined; }
}

function handleEntry(state, str, key) {
  const e = state.entry, step = e.steps[e.step], name = key.name || str;
  if (name === 'escape') {
    e.msg = null;
    if (e.step > 0) { e.step--; return; }
    state.entry = null;
    return;
  }
  if (step.choices) {
    if (name === 'left' || name === 'up') step.value = (step.value + step.choices.length - 1) % step.choices.length;
    if (name === 'right' || name === 'down') step.value = (step.value + 1) % step.choices.length;
  }
  if (isEnter(name) && step.choices) {
    if (e.step < e.steps.length - 1) { e.step++; return; }
    state.entry = null;
    return e.onDone(e.steps.map((s) => s.value));
  }
  if (step.choices) return;
  if (isEnter(name)) {
    const v = step.value.trim();
    if (!v) { e.msg = 'A name cannot be empty.'; return; }
    step.value = v; e.msg = null;
    if (e.step < e.steps.length - 1) { e.step++; return; }
    state.entry = null;
    return e.onDone(e.steps.map((s) => s.value));
  }
  if (name === 'backspace') { step.value = step.value.slice(0, -1); e.msg = null; return; }
  if (typeof str === 'string' && str.length === 1 && str >= ' ' && str <= '~' && !key.ctrl && !key.meta) {
    if (step.value.length < NAME_MAX) { step.value += str; e.msg = null; } else e.msg = `Names are at most ${NAME_MAX} characters.`;
  }
}

function handleControls(state, str, key) {
  const name = key.name || str;
  if (name === 'escape' || isEnter(name)) state.controls = null;
  else if (name === 'up' || name === 'w') state.controls.scroll = Math.max(0, state.controls.scroll - 1);
  // 20 rows of list fit the minimum 80x24 terminal; taller terminals show more.
  else if (name === 'down' || name === 's') state.controls.scroll = Math.min(Math.max(0, controlsLines().length - 20), state.controls.scroll + 1);
}

function handleMenu(state, str, key) {
  const m = state.menu, name = key.name || str;
  if (m.page === 'main') {
    const move = (d) => { let i = m.sel; do i = (i + d + MAIN_ITEMS.length) % MAIN_ITEMS.length; while (!mainItemEnabled(state, i)); m.sel = i; };
    if (name === 'up' || name === 'w') return move(-1);
    if (name === 'down' || name === 's') return move(1);
    if (name === 'escape' || name === 'q') return 'quit';
    if (!isEnter(name)) return;
    m.msg = null;
    switch (MAIN_ITEMS[m.sel]) {
      case 'Continue': return playUniverse(state, continueTarget(state).folder);
      case 'New Universe': return startNewUniverse(state);
      case 'Load Universe': m.universes = listUniverses(state.dataDir); m.page = 'list'; m.listSel = 0; return;
      case 'Controls': state.controls = { scroll: 0 }; return;
      case 'Quit': return 'quit';
    }
    return;
  }
  // universe list
  const list = m.universes;
  if (name === 'escape') { openMainMenu(state); return; }
  if (!list.length) return;
  if (name === 'up' || name === 'w') { m.listSel = Math.max(0, m.listSel - 1); return; }
  if (name === 'down' || name === 's') { m.listSel = Math.min(list.length - 1, m.listSel + 1); return; }
  const u = list[m.listSel];
  if (name === 'd') {
    state.confirm = {
      text: `Delete ${u.meta ? u.meta.name : u.folder} and all its history?`,
      onYes: () => {
        const err = deleteUniverse(state.dataDir, u.folder);
        m.universes = listUniverses(state.dataDir);
        m.listSel = Math.min(m.listSel, Math.max(0, m.universes.length - 1));
        m.msg = err ? { text: `Delete failed: ${err}`, style: S.bred } : { text: `Deleted ${u.meta ? u.meta.name : u.folder}.`, style: S.gray };
      },
    };
    return;
  }
  if (isEnter(name)) {
    if (u.error) { m.msg = { text: `Cannot read ${u.folder}: ${u.error}`, style: S.bred }; return; }
    return playUniverse(state, u.folder);
  }
}

function handleOptions(state, str, key) {
  const { ui, game } = state, o = ui.options, name = key.name || str;
  if (name === 'escape') { ui.options = null; return; }
  if (name === 'up' || name === 'w') { o.sel = (o.sel + OPTIONS.length - 1) % OPTIONS.length; return; }
  if (name === 'down' || name === 's') { o.sel = (o.sel + 1) % OPTIONS.length; return; }
  const item = OPTIONS[o.sel];
  if (item === 'Autosave on dock' && (isEnter(name) || name === 'left' || name === 'right')) {
    state.settings.autosaveOnDock = !state.settings.autosaveOnDock;
    const err = saveSettings(state.dataDir, state.settings);
    if (err) log(game, `Could not store settings: ${err}`, S.bred);
    else log(game, `Autosave on dock ${state.settings.autosaveOnDock ? 'ON' : 'OFF'}.`, S.white);
    return;
  }
  if (!isEnter(name)) return;
  switch (item) {
    case 'Resume': ui.options = null; return;
    case 'Save game': doSave(state, 'Game saved.'); return;
    case 'Controls': state.controls = { scroll: 0 }; return;
    case 'Save & quit to main menu':
      if (!doSave(state, null)) openMainMenu(state, { text: `Saved ${game.universe.name}.`, style: S.bgreen });
      return;
    case 'Save & quit to desktop':
      if (!doSave(state, null)) return 'quit';
      return;
    case 'Quit without saving':
      state.confirm = { text: 'Lose progress since the last save?', onYes: () => 'quit' };
      return;
  }
}

function handleGameKey(state, str, key) {
  const { game, ui } = state, ship = game.ship;
  const name = key.name || str;
  // An open encounter window takes every key: 1-4 choose, any key closes a finished one.
  if (game.encounter) {
    if (game.encounter.done) { closeEncounter(game); return; }
    if (name >= '1' && name <= '4') choose(game, Number(name));
    return;
  }
  if (ui.options) return handleOptions(state, str, key);
  if (game.over) {
    if (isEnter(name)) return recruitCaptain(state, game.universe, `The ${captainOf(game).shipName} is lost. Who takes command next?`);
    if (name === 'm') return openMainMenu(state);
    if (name === 'q') return 'quit';
    return;
  }
  if (name === 'q') { ui.options = { sel: 0 }; return; }

  if (ui.view === 'system') {
    switch (name) {
      case 'up': moveSystemSel(game, ui, -1); return;
      case 'down': moveSystemSel(game, ui, 1); return;
      case 'return': case 'enter': {
        const t = selectedTarget(game, ui);
        if (!t) return;
        if (t.kind === 'body' && bodyKnowledge(game, t.obj) === 'unknown') return log(game, 'That body is uncharted. Fly closer to detect it.', S.byellow);
        ui.view = 'map';
        ui.cursor = { x: t.obj.x, y: t.obj.y };
        return;
      }
      case 'm': case '2': ui.view = 'map'; if (!ui.cursor) ui.cursor = { x: ship.x, y: ship.y }; return;
      case 'escape': case '1': ui.view = 'bridge'; return;
      case '4': openSectorMap(game, ui); return;
      case '5': openGalaxyMap(game, ui); return;
    }
    return;
  }

  if (ui.view === 'sector' || ui.view === 'galaxy') return handleStarMapKey(state, name);

  if (ui.view === 'map') {
    const step = key.shift ? 5 : 1;
    const mv = { up: [0, -1], w: [0, -1], down: [0, 1], s: [0, 1], left: [-1, 0], a: [-1, 0], right: [1, 0], d: [1, 0] }[name];
    if (mv) { ui.cursor.x = clamp(ui.cursor.x + mv[0] * step, 0, MW - 1); ui.cursor.y = clamp(ui.cursor.y + mv[1] * step, 0, MH - 1); return; }
    switch (name) {
      case 'return': case 'enter': {
        const err = addWaypoint(game, ui.cursor.x, ui.cursor.y);
        if (err) log(game, err, S.bred);
        else log(game, `Waypoint ${ship.plan.length} set at ${ui.cursor.x},${ui.cursor.y}.`, S.byellow);
        return;
      }
      case 'backspace': if (ship.plan.pop()) log(game, 'Removed last waypoint.', S.gray); return;
      case 'c': ship.plan = []; log(game, 'Plan cleared.', S.gray); return;
      case 'e': case 'space': engage(game); return;
      case 'x': allStop(game); return;
      case '.': case 'home': ui.cursor = { x: ship.x, y: ship.y }; return;
      case 'tab': {
        const list = [...game.g.pois.values()].filter((p) => p.type !== T.STAR && game.g.known[idx(p.x, p.y)] && !(p.x === ship.x && p.y === ship.y))
          .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y));
        if (!list.length) return;
        ui.tabIdx = (ui.tabIdx + (key.shift ? -1 : 1) + list.length) % list.length;
        ui.cursor = { x: list[ui.tabIdx].x, y: list[ui.tabIdx].y };
        return;
      }
      case 'escape': case 'm': case '1': ui.view = 'bridge'; return;
      case '3': ui.view = 'system'; return;
      case '4': openSectorMap(game, ui); return;
      case '5': openGalaxyMap(game, ui); return;
      case 'b': emergencyTow(game); return;
    }
    return;
  }

  // bridge
  if (ui.mode === 'swap' || ui.mode === 'shop') {
    const slot = SLOTS[ui.slotSel];
    const n = ui.mode === 'swap' ? swapOptions(ship, slot).length : marketRows(game).length;
    if (name === 'escape') { ui.mode = 'slots'; return; }
    if (name === 'up') { ui.listSel = Math.max(0, ui.listSel - 1); return; }
    if (name === 'down') { ui.listSel = Math.min(Math.max(0, n - 1), ui.listSel + 1); return; }
    if (isEnter(name)) {
      if (ui.mode === 'swap') {
        const opts = swapOptions(ship, slot);
        if (opts.length) install(game, slot, opts[ui.listSel]);
        ui.mode = 'slots';
      } else {
        const r = marketRows(game)[ui.listSel];
        if (r) r.act();
        ui.listSel = Math.min(ui.listSel, Math.max(0, marketRows(game).length - 1));
      }
    }
    return;
  }
  const slot = SLOTS[ui.slotSel];
  switch (name) {
    case 'escape': ui.options = { sel: 0 }; return;
    case 'up': ui.slotSel = (ui.slotSel + SLOTS.length - 1) % SLOTS.length; return;
    case 'down': ui.slotSel = (ui.slotSel + 1) % SLOTS.length; return;
    case 'return': case 'enter':
      if (ship.course) return log(game, 'Cannot refit modules in flight. All stop (X) first.', S.byellow);
      ui.mode = 'swap'; ui.listSel = 0; return;
    case 'p': {
      const m = ship.slots[slot];
      if (!m) return;
      if (slot === 'reactor') return log(game, 'Shutting down the reactor would kill the ship.', S.byellow);
      m.on = !m.on;
      const st = shipStats(ship);
      log(game, `${CATALOG[m.id].name} ${m.on ? 'online' : 'offline'}. Power ${st.powerUse}/${st.powerOut}.`, st.powerOk ? S.white : S.bred);
      return;
    }
    case 'u': upgrade(game, slot); return;
    case 's':
      if (!ship.docked) return log(game, 'The market is only open while docked.', S.byellow);
      ui.mode = 'shop'; ui.listSel = 0; return;
    case 'f': refuel(game); return;
    case 'r': repair(game); return;
    case 'd': {
      if (ship.docked) { log(game, `Undocked from ${ship.docked.name}.`, S.gray); ship.docked = null; return; }
      const p = poiAt(game, ship.x, ship.y);
      if (p && p.type === T.STATION && !ship.course) dock(game, p);
      else log(game, 'No station here to dock with.', S.byellow);
      return;
    }
    case 'm': case '2': case 'tab':
      ui.view = 'map';
      if (!ship.plan.length) ui.cursor = { x: ship.x, y: ship.y };
      ui.tabIdx = -1;
      return;
    case '3': ui.view = 'system'; return;
    case '4': openSectorMap(game, ui); return;
    case '5': openGalaxyMap(game, ui); return;
    case 'x': allStop(game); return;
    case 'b': emergencyTow(game); return;
    case 'i': startEncounter(game); return;
  }
}

// Views 4 and 5 open on the ship's own sector.
function openSectorMap(game, ui, sectorId) {
  const here = game.universe.world.galaxy.sectors.flatMap((s) => s.systems).find((s) => s.id === game.systemId);
  ui.mapSector = sectorId || game.systemId.split('.')[0];
  ui.secCur = ui.mapSector === game.systemId.split('.')[0] ? { x: here.gx, y: here.gy } : { x: 2, y: 2 };
  ui.view = 'sector';
}
function openGalaxyMap(game, ui) {
  const sec = findSector(game.universe.world.galaxy, game.systemId);
  ui.galCur = { x: sec.x, y: sec.y };
  ui.view = 'galaxy';
}

function handleStarMapKey(state, name) {
  const { game, ui } = state, gal = game.universe.world.galaxy;
  const mv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[name];
  if (ui.view === 'sector') {
    if (mv) { ui.secCur = { x: clamp(ui.secCur.x + mv[0], 0, gal.sectorGrid.w - 1), y: clamp(ui.secCur.y + mv[1], 0, gal.sectorGrid.h - 1) }; return; }
    if (isEnter(name)) {
      const sec = findSector(gal, ui.mapSector), sys = sec && sectorSystemAt(sec, ui.secCur.x, ui.secCur.y);
      if (!sys || sectorState(game, sec.id) === 'unknown' || sectorState(game, sec.id) === 'detected') return log(game, 'No known system there.', S.byellow);
      const info = jumpInfo(game, sys.id);
      if (!info.ok) return log(game, `Cannot jump to ${sys.name}: ${info.reason}.`, S.bred);
      state.confirm = { text: `Shift jump to ${sys.name}? Uses ${info.cost} Shift Fuel.`, onYes: () => {
        if (jump(game, sys.id)) { ui.view = 'map'; ui.cursor = { x: game.ship.x, y: game.ship.y }; ui.sysSel = 0; }
      } };
      return;
    }
    if (name === '5') return openGalaxyMap(game, ui);
  } else {
    if (mv) { ui.galCur = { x: clamp(ui.galCur.x + mv[0], 0, gal.size.w - 1), y: clamp(ui.galCur.y + mv[1], 0, gal.size.h - 1) }; return; }
    if (isEnter(name)) {
      const sec = gal.sectors[ui.galCur.y * gal.size.w + ui.galCur.x], st = sectorState(game, sec.id);
      if (st !== 'charted' && st !== 'explored') return log(game, `Sector ${sec.id} is not charted. Buy charts at a station, or jump there.`, S.byellow);
      return openSectorMap(game, ui, sec.id);
    }
    if (name === '4') return openSectorMap(game, ui);
  }
  switch (name) {
    case 'm': case '2': ui.view = 'map'; if (!ui.cursor) ui.cursor = { x: game.ship.x, y: game.ship.y }; return;
    case '3': ui.view = 'system'; return;
    case 'escape': case '1': ui.view = 'bridge'; return;
  }
}

module.exports = { handleKey };
