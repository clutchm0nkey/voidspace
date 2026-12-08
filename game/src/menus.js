'use strict';
// App state above the game: screens, menus, new universe / captain flows, saving, pause.
const { S } = require('./util');
const { randomUniverseName, randomCaptainName } = require('./galaxy');
const { newCaptainGame, newGame, captainOf, log, update } = require('./sim');
const { GALAXY_SIZES } = require('./galaxygen');
const { loadSettings, saveUniverse, readSave, universeFromSave, gameFromSave, listUniverses, removeOldUniverses } = require('./saves');
const { newUI } = require('./ui');

// state = { screen: 'menu' | 'game', menu, game, ui, settings, dataDir, ... }
// Overlays drawn and handled above any screen: confirm (Y/N), entry (typing a name), controls.
const MAIN_ITEMS = ['Continue', 'New Universe', 'Load Universe', 'Controls', 'Quit'];

const OPTIONS = ['Resume', 'Save game', 'Autosave on dock', 'Controls', 'Save & quit to main menu', 'Save & quit to desktop', 'Quit without saving'];

const NAME_MAX = 20;

function newState(opts) {
  const state = { screen: 'menu', menu: null, game: null, ui: null, confirm: null, entry: null, controls: null,
    dataDir: opts.dataDir, seedArg: opts.seed == null ? null : opts.seed, rnd: opts.rnd, now: opts.now || (() => Date.now()),
    settings: loadSettings(opts.dataDir) };
  const removed = removeOldUniverses(opts.dataDir);
  openMainMenu(state, removed ? { text: `Removed ${removed} universe(s) made by an older version of the game.`, style: S.byellow } : null);
  return state;
}

function openMainMenu(state, msg = null) {
  Object.assign(state, { screen: 'menu', game: null, ui: null });
  state.menu = { page: 'main', sel: 0, universes: listUniverses(state.dataDir), listSel: 0, msg };
  if (!mainItemEnabled(state, 0)) state.menu.sel = 1;
}

const continueTarget = (state) => state.menu.universes.find((u) => u.meta && u.meta.captain);

const mainItemEnabled = (state, i) => i !== 0 || !!continueTarget(state);

function enterGame(state, game) {
  Object.assign(state, { screen: 'game', game, ui: newUI(), menu: null });
}

function doSave(state, okMsg) {
  const err = saveUniverse(state.dataDir, state.game, state.now());
  if (err) log(state.game, `Save failed: ${err}`, S.bred);
  else if (okMsg) log(state.game, okMsg, S.bgreen);
  return err;
}

// Saves the game layer asked for: always after a death, after docking if autosave is on.
function processPending(state) {
  if (state.screen !== 'game' || !state.game) return;
  const p = state.game.pending;
  if (p.deathSave) { p.deathSave = false; p.dockSave = false; doSave(state, null); }
  // No autosave while the encounter window is open: it saves as soon as the window closes.
  if (p.dockSave && !state.game.encounter) { p.dockSave = false; if (state.settings.autosaveOnDock) doSave(state, 'Autosaved.'); }
}

const paused = (state) => !!(state.ui.options || state.confirm || state.entry || state.controls);

function tick(state, dt) {
  if (state.screen === 'game' && !paused(state)) update(state.game, dt);
  processPending(state);
}

// steps: [label, value] for a typed name, or [label, null, choices] for a pick from a list
// (its value is the chosen index).
function askNames(state, title, intro, steps, onDone) {
  state.entry = { title, intro, steps: steps.map(([label, value, choices]) => (choices ? { label, choices, value: 0 } : { label, value })), step: 0, msg: null, onDone };
}

function startNewUniverse(state) {
  askNames(state, 'NEW UNIVERSE', 'Name your universe and your captain, then choose the galaxy size.',
    [['Universe name', randomUniverseName(state.rnd)], ['Captain name', randomCaptainName(state.rnd)], ['Galaxy size', null, GALAXY_SIZES.map((s) => s.label)]],
    ([uName, cName, size]) => {
      const seed = state.seedArg != null ? state.seedArg : Math.floor(state.rnd() * 1e9);
      enterGame(state, newGame(seed, uName, cName, GALAXY_SIZES[size]));
      doSave(state, null);
    });
}

function recruitCaptain(state, universe, intro) {
  askNames(state, 'NEW CAPTAIN', intro, [['Captain name', randomCaptainName(state.rnd)]], ([cName]) => {
    enterGame(state, newCaptainGame(universe, cName));
    doSave(state, null);
  });
}

function playUniverse(state, folder) {
  let data, game;
  try { data = readSave(state.dataDir, folder); game = gameFromSave(data, folder); } catch (e) {
    state.menu.msg = { text: `Cannot read ${folder}: ${e.message}`, style: S.bred };
    return;
  }
  if (game) {
    enterGame(state, game);
    log(game, `Welcome back, Capt. ${captainOf(game).name}.`, S.bcyan);
    return;
  }
  const universe = universeFromSave(data, folder);
  recruitCaptain(state, universe, `${universe.name} has no living captain. Who takes command?`);
}

module.exports = { MAIN_ITEMS, OPTIONS, NAME_MAX, newState, openMainMenu, continueTarget, mainItemEnabled,
  enterGame, doSave, processPending, tick, startNewUniverse, recruitCaptain, playUniverse };
