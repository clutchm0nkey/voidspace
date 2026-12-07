'use strict';
// VS-003 Part 1 checks: star system generation, the world hierarchy, knowledge, the System
// listing and save format v2. Generation rules are swept over 300 seeds.
const fs = require('fs');
const path = require('path');
const { mulberry32 } = require('../src/util');
const { shipStats } = require('../src/catalog');
const { MW, MH, T, ROMAN, idx, inb } = require('../src/galaxy');
const { genSystem, startReady, beltCell, polar } = require('../src/systemgen');
const { genWorld, buildGrid, findSystem } = require('../src/world');
const { newGame, newCaptainGame, enterCell, bodyKnowledge } = require('../src/sim');
const { serializeUniverse, saveUniverse, loadUniverse, listUniverses } = require('../src/saves');
const { newState, enterGame } = require('../src/menus');
const { render } = require('../src/render');
const { handleKey } = require('../src/input');

const SEEDS = 300;

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// Every structural rule for one system; returns the first broken rule or null.
function systemProblem(sys) {
  if (sys.stars.length < 1 || sys.stars.length > 4) return `${sys.stars.length} stars`;
  for (const s of sys.stars) {
    for (const f of ['type', 'size', 'tempK', 'luminosity', 'ageGyr', 'stability', 'role']) if (s[f] === undefined) return `star ${s.id} has no ${f}`;
  }
  const groupIds = new Set(sys.groups.map((g) => g.id)), byId = new Map(sys.bodies.map((b) => [b.id, b]));
  for (const g of sys.groups) {
    const bands = sys.bands.filter((b) => b.group === g.id);
    for (let i = 1; i < bands.length; i++) if (bands[i].ry <= bands[i - 1].ry || bands[i].index !== i) return `bands of ${g.id} out of order`;
  }
  const bandKeys = new Set();
  for (const b of sys.bodies) {
    if (b.kind === 'moon') { if (!byId.has(b.parentId) || byId.get(b.parentId).kind !== 'planet') return `moon ${b.designation} has no parent planet`; continue; }
    if (!groupIds.has(b.parentId)) return `${b.designation} has no parent star group`;
    const key = `${b.parentId}:${b.band}`;
    if (bandKeys.has(key)) return `two bodies share band ${key}`;
    bandKeys.add(key);
    const band = sys.bands.find((bb) => bb.group === b.parentId && bb.index === b.band);
    if (!band || band.bodyId !== b.id) return `${b.designation} is not on its band`;
    if (b.kind === 'planet' && Math.abs(polar(band, b.x, b.y).r - band.ry) > 0.75) return `${b.designation} is off its track`;
    if (b.kind === 'belt' && !b.deposits.length) return `${b.designation} has no deposits`;
  }
  for (const s of sys.stations) if (!groupIds.has(s.parentId) && !byId.has(s.parentId)) return `station ${s.name} has no parent`;
  // Designations: numerals in orbit order per parent, letters per planet, belts numbered apart.
  for (const g of sys.groups) {
    const planets = sys.bodies.filter((b) => b.kind === 'planet' && b.parentId === g.id).sort((a, b) => a.band - b.band);
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.designation !== `${g.designation} ${ROMAN[i]}`) return `${p.designation} should be ${g.designation} ${ROMAN[i]}`;
      const moons = sys.bodies.filter((m) => m.parentId === p.id);
      for (let j = 0; j < moons.length; j++) if (moons[j].designation !== `${p.designation} ${'abcdefgh'[j]}`) return `moon ${moons[j].designation} misnamed`;
    }
  }
  const belts = sys.bodies.filter((b) => b.kind === 'belt').sort((a, b) => a.band - b.band);
  for (let i = 0; i < belts.length; i++) if (belts[i].designation !== `${sys.name} Belt ${ROMAN[i]}`) return `belt ${belts[i].designation} misnamed`;
  // Zones drive class and ice.
  for (const b of sys.bodies) {
    if (b.kind === 'belt') continue;
    if (b.class === 'Volcanic' && b.zone === 'outer' && b.kind === 'planet') return `volcanic world ${b.designation} in the outer zone`;
    if (b.class === 'Gas Giant' && b.band === 0) return `gas giant ${b.designation} in the innermost band`;
    if (b.ice !== b.tempC < -20) return `${b.designation} ice does not follow temperature`;
  }
  // One object per cell, all inside the grid.
  const cells = new Set();
  for (const o of [...sys.stars, ...sys.bodies.filter((b) => b.kind !== 'belt'), ...sys.stations]) {
    if (!inb(o.x, o.y)) return `${o.id} outside the grid`;
    const k = idx(o.x, o.y);
    if (cells.has(k)) return `two objects in cell ${o.x},${o.y}`;
    cells.add(k);
  }
  return null;
}

// Can a ship get from beside the primary star to the edge of the grid without touching rocks?
function escapes(sys, blockGaps) {
  const g = buildGrid(sys), blocked = new Uint8Array(MW * MH);
  for (let i = 0; i < blocked.length; i++) blocked[i] = g.tiles[i] === T.ASTEROID || g.tiles[i] === T.STAR ? 1 : 0;
  if (blockGaps) {
    for (const belt of sys.bodies.filter((b) => b.kind === 'belt')) {
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (beltCell(belt, x, y, true)) blocked[idx(x, y)] = 1;
    }
  }
  const s = sys.stars.find((st) => st.group === sys.groups[0].id);
  const start = idx(s.x, s.y + 1), seen = new Uint8Array(MW * MH), q = [start];
  seen[start] = 1;
  while (q.length) {
    const c = q.pop(), cx = c % MW, cy = (c / MW) | 0;
    if (cx === 0 || cy === 0 || cx === MW - 1 || cy === MH - 1) return true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy, ni = idx(nx, ny);
      if (inb(nx, ny) && !seen[ni] && !blocked[ni]) { seen[ni] = 1; q.push(ni); }
    }
  }
  return false;
}

function selftestSystems(tmp) {
  // --- generation rules over 300 seeds: start systems and free-standing systems
  let firstProblem = null, startBroken = 0, closePairs = 0, wide = 0, belts = 0, gapsOk = true, sealed = 0;
  const kinds = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const world = genWorld(seed * 7919 + 13);
    const start = findSystem(world, world.start.systemId);
    const other = genSystem(seed * 104729 + 7, 'A1.X1', 'Probe', {});
    for (const sys of [start, other]) {
      const p = systemProblem(sys);
      if (p && !firstProblem) firstProblem = `seed ${seed} ${sys.id}: ${p}`;
      kinds[sys.stars.length]++;
      if (sys.groups[0].close && sys.bodies.some((b) => b.kind === 'planet' && b.parentId === sys.groups[0].id)) closePairs++;
      const comp = sys.groups[1];
      if (comp && sys.bodies.some((b) => b.kind === 'planet' && b.parentId === comp.id)) {
        wide++;
        const pl = sys.bodies.find((b) => b.kind === 'planet' && b.parentId === comp.id);
        if (!pl.designation.startsWith(`${sys.name} ${comp.letters} `)) firstProblem = firstProblem || `${pl.designation} is not named for ${comp.letters}`;
      }
      if (sys.bodies.some((b) => b.kind === 'belt')) {
        belts++;
        if (!escapes(sys, false)) { gapsOk = false; firstProblem = firstProblem || `seed ${seed} ${sys.id}: belts have no passable gap`; }
        if (!escapes(sys, true)) sealed++;
      }
    }
    const drive = start.stations.some((s) => s.shop.some((it) => it.id === 'shift_drive' && it.level === 1));
    if (!startReady(start) || world.start.stationId !== start.start || !start.stations.some((s) => s.refinery) || !drive ||
      start.stations.some((s) => s.abandoned) || start.state !== 'controlled') startBroken++;
  }
  assert(!firstProblem, `${SEEDS * 2} systems: stars, ordered bands, parentage, numerals, zones and one object per cell` + (firstProblem ? `: ${firstProblem}` : ''));
  assert(kinds[1] > 0 && kinds[2] > 0 && kinds[3] > 0, `single, binary and trinary systems all occur (${JSON.stringify(kinds)})`);
  assert(closePairs > 0 && wide > 0, `close pairs have circumbinary AB planets (${closePairs}), wide companions have their own (${wide})`);
  assert(gapsOk && belts > 0 && sealed > 0, `every belt leaves a gap ships can route through (${belts} systems; ${sealed} sealed when the gaps are filled)`);
  assert(!startBroken, `the starting system guarantees hold over ${SEEDS} seeds (2 working stations selling Shift Fuel, a Shift Drive Mk1 and a refinery, 4 surveyable bodies, a belt, a shift-gas giant, 800cr+ of surveys)`);
  assert(JSON.stringify(genWorld(4242)) === JSON.stringify(genWorld(4242)) && JSON.stringify(genSystem(99, 'A1.C3', 'Same')) === JSON.stringify(genSystem(99, 'A1.C3', 'Same')),
    'the same seed and generator version give an identical system');

  // --- world hierarchy, save format v2, designations stable through save/load and surveys
  const game = newGame(12345, 'Orbit Test', 'Vera');
  const gal = game.universe.world.galaxy;
  assert(gal.sectors.length === 25 && gal.sectors.every((s) => s.systems.length >= 1) && game.systemId === gal.start.systemId && game.g.system === findSystem(gal, gal.start.systemId),
    'a new universe holds galaxy (5 x 5) -> sectors -> systems, and the captain flies in the start system');
  const data = serializeUniverse(game, '2026-12-07T12:00:00.000Z');
  assert(data.version === 3 && data.universe.world.galaxy && data.captain.knowledge.systems[game.systemId], 'saves are format v3 with the world and the captain\'s knowledge');
  const names = (gm) => gm.g.system.bodies.map((b) => b.id + '=' + b.designation).join('|');
  const before = names(game);
  const target = game.g.system.bodies.find((b) => b.kind === 'planet' && bodyKnowledge(game, b) === 'unknown');
  assert(target && game.g.known[idx(target.x, target.y)] === 0, `undetected bodies start unknown (${target.designation})`);
  const st = mkState(tmp, 'orbit');
  enterGame(st, game);
  st.ui.view = 'system';
  const listing0 = render(st, 80, 24).toPlain();
  assert(listing0.includes('uncharted body') && !listing0.includes(target.designation), 'the listing shows undetected bodies as "uncharted body" without their name');
  game.ship.docked = null; game.ship.x = target.x; game.ship.y = target.y;
  enterCell(game, shipStats(game.ship));
  assert(bodyKnowledge(game, target) === 'surveyed' && game.ship.surveyValue === target.surveyValue, `flying onto ${target.designation} surveys it, worth ${target.surveyValue}cr`);
  while (render(st, 80, 24).toPlain().split('\n').every((l) => !l.startsWith('>') || !l.includes(target.designation))) {
    const was = st.ui.sysSel;
    handleKey(st, 'down', { name: 'down' });
    if (st.ui.sysSel === was) break;
  }
  const detail = render(st, 80, 24).toPlain();
  assert(detail.includes('Deposits:') && detail.includes(target.class), 'the listing shows a surveyed body\'s class details and deposits');
  handleKey(st, 'return', { name: 'return' });
  assert(st.ui.view === 'map' && st.ui.cursor.x === target.x && st.ui.cursor.y === target.y, 'Enter on the listing shows the body on the system map');
  assert(names(game) === before, 'designations do not change when the captain\'s knowledge changes');
  game.universe.folder = null;
  saveUniverse(tmp, game, Date.UTC(2026, 11, 7));
  const back = loadUniverse(tmp, game.universe.folder);
  assert(names(back) === before && bodyKnowledge(back, back.g.bodies.get(target.id)) === 'surveyed', 'designations and knowledge are identical after save and load');
  const heir = newCaptainGame(back.universe, 'Nils Heir');
  assert(bodyKnowledge(heir, heir.g.bodies.get(target.id)) !== 'surveyed', 'a survey reveals details for that captain only');

  // --- the listing fits 80 x 24 and scrolls for big systems
  let big = null;
  for (let seed = 1; seed < 400 && !big; seed++) {
    const gm = newGame(seed, 'Big', 'Bo');
    gm.knowledge.surveyed = gm.g.system.bodies.map((b) => b.id);
    const s2 = mkState(tmp, 'big');
    enterGame(s2, gm);
    s2.ui.view = 'system';
    if (require('../src/systemview').systemRows(gm).length > 18) big = s2;
  }
  assert(big, 'found a system with more rows than the screen');
  const top = render(big, 80, 24).toPlain();
  for (let i = 0; i < 60; i++) handleKey(big, 'down', { name: 'down' });
  const end = render(big, 80, 24).toPlain();
  const last = require('../src/systemview').systemRows(big.game).filter((r) => r.target).pop();
  assert(top.split('\n').length === 24 && top.split('\n').every((l) => l.length <= 80) && end !== top && end.includes(last.text.trim().slice(0, 20)),
    'the System listing fits 80x24 and scrolls to its last entry');

  // --- version-1 universes are removed at start-up; unreadable folders are left alone
  const dv = path.join(tmp, 'sys-v1');
  const mk = (folder, text) => { fs.mkdirSync(path.join(dv, 'saves', folder), { recursive: true }); fs.writeFileSync(path.join(dv, 'saves', folder, 'universe.json'), text); };
  mk('old-sector', JSON.stringify({ version: 1, meta: { name: 'Old Sector', savedAt: '2026-12-01T00:00:00.000Z' }, universe: { name: 'Old Sector' }, captain: null }));
  mk('broken-sector', '{ not json');
  const sv = mkState(tmp, 'v1');
  const left = listUniverses(dv).map((u) => u.folder);
  assert(!left.includes('old-sector') && left.includes('broken-sector') && /Removed 1 universe/.test(render(sv, 80, 24).toPlain()),
    'version-1 universes are removed at start-up (unreadable folders kept) and the main menu says so');
}

function mkState(tmp, name) {
  return newState({ dataDir: path.join(tmp, 'sys-' + name), rnd: mulberry32(7), now: () => Date.UTC(2026, 11, 7) });
}

module.exports = { selftestSystems };
