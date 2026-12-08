'use strict';
// VS-003 Part 3 step 5: anomalies on the maps and in the listings. The System map glyphs, the
// cursor panel and the legend line, the System listing ANOMALIES section with Enter, and the
// Sector map count line, all drawn at 80 x 24 and checked with toPlain.
const path = require('path');
const { mulberry32, clamp } = require('../src/util');
const { MW, MH } = require('../src/galaxy');
const { newGame } = require('../src/sim');
const { anomalyCounts } = require('../src/anomalies');
const { newState, enterGame } = require('../src/menus');
const { render } = require('../src/render');
const { handleKey } = require('../src/input');
const { systemRows } = require('../src/systemview');

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// The System map viewport at 80 x 24: rows 2..17, 46 cells wide, origin follows the cursor
// exactly as drawMap clamps it, so a cell can be found by its grid position.
const TOP = 2, VW = 46, VH = 16;
const cellOf = (a) => ({ row: TOP + a.y - clamp(a.y - (VH >> 1), 0, MH - VH), col: a.x - clamp(a.x - (VW >> 1), 0, MW - VW) });

function selftestMaps(tmp) {
  const st = newState({ dataDir: path.join(tmp, 'maps'), rnd: mulberry32(7), now: () => Date.UTC(2026, 11, 7) });
  const game = newGame(12345, 'Map Test', 'Mo');
  enterGame(st, game);
  const sys = game.g.system, a = sys.anomalies[0];
  assert(a, 'the start system has anomalies to draw');
  game.log.length = 0; // the sensor lines from entering would leak anomaly names into every view
  const plain = () => render(st, 80, 24).toPlain();
  const glyphAt = (an) => plain().split('\n')[cellOf(an).row][cellOf(an).col];
  const near = a.nearId ? sys.bodies.find((b) => b.id === a.nearId) : null;

  // --- undetected: the anomaly appears on no map, listing or panel
  delete game.knowledge.anomalies[a.id];
  st.ui.view = 'map'; st.ui.cursor = { x: a.x, y: a.y };
  let p = plain();
  assert(!p.includes(a.name), 'an undetected anomaly is absent from the System map and the cursor panel');
  st.ui.view = 'system';
  p = plain();
  assert(!p.includes(a.name) && !p.includes('ANOMALIES'), 'an undetected anomaly is absent from the System listing');

  // --- detected, danger 0-2: ? at its cell, legend line, and the cursor panel describes it
  a.danger = 1;
  game.knowledge.anomalies[a.id] = 'detected';
  st.ui.view = 'map'; st.ui.cursor = { x: a.x, y: a.y };
  p = plain();
  assert(glyphAt(a) === '?', 'a detected anomaly with danger <= 2 draws ? over its cell on the System map');
  assert(p.includes('? anomaly  ! dangerous  x empty'), 'the map side-panel legend gains the anomaly line');
  assert(p.includes(a.name) && p.includes(`${a.category}, danger 1`) && p.includes(`Near ${near ? near.designation : 'open space'}`) &&
    p.split('\n').some((r) => r.endsWith('detected')),
    'the cursor panel shows the anomaly name, category, danger, the body it is near and its status');

  // --- detected, danger 3-5: ! at its cell
  a.danger = 4;
  assert(glyphAt(a) === '!', 'a detected anomaly with danger >= 3 draws ! over its cell');

  // --- resolved: x at its cell, and the panel names the captain who resolved it
  a.resolved = { by: game.captainId, time: game.universe.time };
  assert(glyphAt(a) === 'x', 'a resolved anomaly draws x over its cell');
  p = plain();
  assert(p.split('\n').some((r) => r.endsWith('resolved by Capt. Mo')), 'the cursor panel says who resolved the anomaly');

  // --- the System listing gains an ANOMALIES section after the stations, listing the anomaly
  const rows = systemRows(game), selIdx = [];
  rows.forEach((r, i) => { if (r.target) selIdx.push(i); });
  st.ui.sysSel = selIdx.findIndex((i) => rows[i].target.kind === 'anomaly');
  assert(rows[selIdx[st.ui.sysSel]].target.obj === a, 'the ANOMALIES row is selectable like the other rows');
  st.ui.view = 'system';
  p = plain();
  assert(p.includes('ANOMALIES') && p.includes(a.name) && p.includes(`danger 4  resolved`),
    'the System listing shows an ANOMALIES section with the detected anomaly, its danger and status');
  handleKey(st, 'return', { name: 'return' });
  assert(st.ui.view === 'map' && st.ui.cursor.x === a.x && st.ui.cursor.y === a.y,
    'Enter on an ANOMALIES row shows the anomaly on the System map');

  // --- the Sector map panel counts this captain's known and resolved anomalies
  const c = anomalyCounts(game, sys);
  handleKey(st, '4', { name: '4' });
  p = plain();
  assert(st.ui.view === 'sector' && p.includes(`Anomalies: ${c.known} known, ${c.resolved} resolved`),
    'the Sector map side panel adds the Anomalies known/resolved line for the explored system');
}

module.exports = { selftestMaps };