'use strict';
// VS-003 Part 3 step 4: the encounter window and its keys, driven through handleKey on a real
// app state. I opens it on a detected anomaly, the game freezes while it is open, only 1-4 act,
// any key closes a finished one, and the autosave waits for the window.
const path = require('path');
const fs = require('fs');
const { mulberry32 } = require('../src/util');
const { newGame } = require('../src/sim');
const { encounterView } = require('../src/anomalies');
const { newState, enterGame, tick } = require('../src/menus');
const { render } = require('../src/render');
const { handleKey } = require('../src/input');
const { CONTROLS, helpLine, controlsLines } = require('../src/controls');

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

const press = (state, k) => handleKey(state, k, { name: k });
const rowsOf = (state, w = 80, h = 24) => render(state, w, h).toPlain().split('\n');

// A real anomaly of a start system that matches (category and, when wanted, not a trap), with
// the captain parked on its cell and the anomaly detected, in a fresh app state.
let dirs = 0;
function onAnomaly(tmp, cat, noTrap) {
  const dir = path.join(tmp, `encwin${++dirs}`);
  for (let seed = 1; seed <= 60; seed++) {
    const game = newGame(seed, 'Window Test', 'Tester');
    const a = (game.g.system.anomalies || []).find((x) => (!cat || x.category === cat) && (!noTrap || !x.trap));
    if (!a) continue;
    game.ship.docked = null; game.ship.course = null; game.ship.x = a.x; game.ship.y = a.y;
    game.knowledge.anomalies[a.id] = 'detected';
    const state = newState({ dataDir: dir, rnd: mulberry32(7), now: () => Date.UTC(2026, 11, 7, 12) });
    enterGame(state, game);
    state.settings.autosaveOnDock = true;
    return { state, game, a, dir };
  }
  throw new Error('no start system holds that anomaly');
}

// The 1-based key of the choice with this label, read from what the engine is showing.
const keyOf = (game, label) => {
  const i = encounterView(game).choices.findIndex((c) => c.label === label);
  assert(i >= 0, `the encounter shows the choice '${label}'`);
  return String(i + 1);
};

const savedUniverses = (dir) => {
  const root = path.join(dir, 'saves');
  return fs.existsSync(root) ? fs.readdirSync(root) : [];
};

function selftestEncounterKeys(tmp) {
  // --- I on the bridge opens the window on the anomaly under the ship, drawn inside 80 x 24
  const w = onAnomaly(tmp, 'wreckage');
  const { state, game, a } = w;
  press(state, 'i');
  assert(game.encounter && game.encounter.anomalyId === a.id && state.ui.view === 'bridge',
    'I on the bridge opens the encounter window on the detected anomaly');
  const rows = rowsOf(state);
  assert(rows.length === 24 && rows.every((l) => l.length <= 80), 'the window fits an 80 x 24 screen');
  assert(!rows.some((l) => l.includes('null') || l.includes('undefined')), 'no window row ever shows null or undefined');
  assert(rows.filter((l) => l.trim().startsWith('|') && l.trim().endsWith('|')).length >= 6,
    'every interior row of the window has a border on both sides');
  assert(rows.some((l) => l.includes(a.name.toUpperCase()) && l.includes(`danger ${a.danger}`)),
    'the top border carries the anomaly name and its danger');
  assert(rows.some((l) => l.includes('Turn 1') && l.includes('HULL [') && l.includes(`${game.ship.hull}/${game.ship.maxHull}`)),
    'the window shows the turn and the hull bar');
  const v = encounterView(game), words = v.text.split(/\s+/);
  assert(rows.some((l) => l.includes(words[0])) && rows.some((l) => l.includes(words[words.length - 1])),
    'the scene text is word-wrapped inside the box');
  const checked = v.choices.find((c) => c.skill);
  assert(rows.some((l) => l.includes(checked.skill) && l.includes(`${checked.chance}%`)),
    `a checked choice shows its skill and the ${checked.chance}% chance`);
  const unchecked = rows.find((l) => l.includes(v.choices[v.choices.length - 1].label));
  assert(unchecked && !unchecked.includes('%'), 'a choice without a check shows no skill and no chance');
  assert(rows[23].includes('1-4:choose'), 'the help line of an open encounter is 1-4:choose');
  const wide = rowsOf(state, 100, 30);
  assert(wide.length === 30 && wide.every((l) => l.length <= 100) && wide.some((l) => l.includes(a.name.toUpperCase())),
    'the window stays inside a larger terminal too');

  // --- every other key is ignored while the window is open
  const before = JSON.stringify([game.encounter, game.log.length, state.ui.view, state.ui.options]);
  for (const k of ['escape', 'q', 'm', 'tab', 'up', 'return', '5']) press(state, k);
  assert(JSON.stringify([game.encounter, game.log.length, state.ui.view, state.ui.options]) === before,
    'keys other than 1-4 change nothing while the encounter is open');

  // --- game time and the ship do not move while the window is open
  const t0 = game.time, ut = game.universe.time, pos = `${game.ship.x},${game.ship.y}`;
  for (let i = 0; i < 5; i++) tick(state, 1);
  assert(game.time === t0 && game.universe.time === ut && `${game.ship.x},${game.ship.y}` === pos,
    'game time and the ship do not advance while the encounter is open');

  // --- a number key plays the choice; the finished window asks for any key; any key closes it
  press(state, keyOf(game, 'Leave'));
  assert(game.encounter.done && game.encounter.outcome === 'left' && a.resolved === null && game.encounter.turn === 2,
    'a number key plays the choice and leaving ends the encounter unresolved');
  const done = rowsOf(state);
  assert(done.some((l) => l.includes('Press any key')) && !done.some((l) => l.includes('%')),
    'a finished encounter shows its outcome and Press any key instead of choices');
  assert(done.some((l) => l.trim().startsWith('|') && l.trim().endsWith('|')) &&
    done.filter((l) => l.includes('You leave.')).length === 1, 'the finished window is bordered and says what happened');
  assert(done[23].includes('any key:close'), 'the help line of a finished encounter is any key:close');
  press(state, 'x');
  assert(game.encounter === null && rowsOf(state).length === 24, 'any key closes a finished encounter');

  // --- a save asked for during the encounter waits until the window closes
  const d = onAnomaly(tmp, 'distress', true);
  press(d.state, 'i');
  press(d.state, keyOf(d.game, 'Answer and approach'));
  press(d.state, keyOf(d.game, 'Transfer power and patch them up'));
  assert(d.game.encounter.done && d.game.encounter.outcome === 'resolved' && d.a.resolved && d.game.pending.dockSave === true,
    'the distress script resolves by keys and asks for a save');
  const paid = rowsOf(d.state);
  assert(paid.some((l) => l.includes('Salvage aboard:')) && paid.some((l) => l.includes('cr')),
    'the finished window lists the reward');
  for (let i = 0; i < 3; i++) tick(d.state, 1);
  assert(savedUniverses(d.dir).length === 0 && d.game.pending.dockSave === true,
    'no autosave happens while the encounter window is still open');
  press(d.state, 'm');
  assert(d.game.encounter === null, 'the finished window closes on any key');
  tick(d.state, 1);
  assert(savedUniverses(d.dir).length === 1 && d.game.pending.dockSave === false,
    'the pending save happens as soon as the window is closed');

  // --- I with no anomaly under the ship logs the refusal and opens nothing
  const r = onAnomaly(tmp);
  r.game.ship.docked = null;
  r.game.ship.x = 1; r.game.ship.y = 1;
  press(r.state, 'i');
  assert(!r.game.encounter && r.game.log[r.game.log.length - 1].msg === 'No anomaly here.',
    'I away from an anomaly logs the refusal reason');

  // --- the Controls screen and the help lines carry I and 1-4
  const lines = controlsLines().map((l) => l.text);
  assert(lines.some((l) => l.startsWith('  I ') && l.toLowerCase().includes('anomaly')),
    'the Controls screen has the I row in the Bridge group');
  assert(controlsLines().some((l) => l.text === 'ENCOUNTER') &&
    lines.some((l) => l.startsWith('  1 / 2 / 3 / 4') && l.toLowerCase().includes('choose')),
    'the Controls screen has an Encounter group with 1-4');
  assert(CONTROLS.some((c) => c.group === 'Bridge' && c.ids.includes('i')) &&
    CONTROLS.some((c) => c.group === 'Encounter' && c.ids.join() === '1,2,3,4'),
    'I and 1-4 are listed in CONTROLS');
  assert(helpLine('bridge').includes('I:inv') && helpLine('encounter') === '1-4:choose',
    'the bridge help line shows I:inv and the encounter help line 1-4:choose');
  const ctxs = ['bridge', 'docked', 'map', 'system', 'sector', 'galaxy', 'list', 'options', 'over', 'menu',
    'universes', 'entry', 'controls', 'encounter'];
  assert(ctxs.every((c) => helpLine(c).length <= 78), 'every help line, encounter included, is 78 characters or less');
}

module.exports = { selftestEncounterKeys };