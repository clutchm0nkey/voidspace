'use strict';
// VS-003 Part 3 checks, step 1: anomaly generation and determinism. Swept over 300 systems
// (100 seeds x 3 sectors), 300 start systems and the wreck and resource rules. The encounter
// engine, detection and the stored-system backfill are checked in later steps.
const { mulberry32 } = require('../src/util');
const { RESOURCES, rollDeposits } = require('../src/resources');
const { CATALOG, buyPrice } = require('../src/catalog');
const { inb, idx, nearStar } = require('../src/galaxy');
const { genSystem } = require('../src/systemgen');
const { genGalaxy, systemOptions } = require('../src/galaxygen');
const { genWorld, findSystem, findSector } = require('../src/world');
const { ANOMALY_GEN_VERSION, CATEGORIES, genAnomalies, wreckAnomaly } = require('../src/anomalygen');

const SEEDS = 100;
const START_SEEDS = 300;
const CLASSES = ['Terrestrial', 'Desert', 'Oceanic', 'Ice', 'Volcanic', 'Gas Giant', 'Toxic', 'Barren', 'Habitable', 'Artificial', 'Exotic', 'Belt'];

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// What one reward is worth in cr, counted the way the generator counts it: credits and data 1:1,
// Shift Fuel 30, charts 100, materials at floor(value / 2), modules at buyPrice x 0.4.
function rewardValue(r) {
  let v = r.credits + r.data + r.shiftFuel * 30 + (r.charts ? 100 : 0);
  for (const [id, n] of Object.entries(r.materials)) v += Math.floor(RESOURCES[id].value / 2) * n;
  for (const m of r.modules) v += Math.round(buyPrice(m) * 0.4);
  return v;
}

// The first broken spec 6.2 property of one anomaly, or null (placement is checked apart).
function anomalyProblem(a, sys, sector) {
  const cat = CATEGORIES.find((c) => c.id === a.category);
  if (!a.id.startsWith(sys.id + '.A')) return `${a.id}: id is not the system id + .An`;
  if (!a.name) return `${a.id}: no name`;
  if (!cat) return `${a.id}: category ${a.category} is not one of the 9`;
  if (!inb(a.x, a.y)) return `${a.id}: cell ${a.x},${a.y} outside the grid`;
  if (a.nearId !== null && !sys.bodies.some((b) => b.id === a.nearId)) return `${a.id}: nearId ${a.nearId} is not a body`;
  if (!Number.isInteger(a.danger) || a.danger < 0 || a.danger > 5) return `${a.id}: danger ${a.danger}`;
  const lo = Math.min(5, Math.max(0, sector.danger + cat.offset - 1)), hi = Math.min(5, sector.danger + cat.offset + 1);
  if (a.danger < lo || a.danger > hi) return `${a.id}: danger ${a.danger} outside ${lo}..${hi}`;
  if (a.faintness !== cat.faint || ![0, 2, 4].includes(a.faintness)) return `${a.id}: faintness ${a.faintness}`;
  if (!(a.seed >= 0 && (a.seed >>> 0) === a.seed)) return `${a.id}: seed ${a.seed} is not a uint32`;
  if (typeof a.trap !== 'boolean' || (a.trap && a.category !== 'distress')) return `${a.id}: bad trap ${a.trap}`;
  const r = a.reward;
  if (!r || typeof r.credits !== 'number' || r.credits < 0 || typeof r.data !== 'number' || typeof r.shiftFuel !== 'number' ||
    typeof r.charts !== 'boolean' || !r.materials || !Array.isArray(r.modules)) return `${a.id}: reward lacks its fields`;
  for (const id of Object.keys(r.materials)) if (!RESOURCES[id]) return `${a.id}: unknown material ${id}`;
  for (const m of r.modules) if (!CATALOG[m.id] || !m.level) return `${a.id}: unknown module ${m.id}`;
  if (a.resolved !== null) return `${a.id}: resolved should start null`;
  return null;
}

// Occupied cells of a system: stars, planets, moons and stations (belts are rings, not cells).
function occupiedCells(sys) {
  const cells = new Set();
  for (const s of sys.stars) cells.add(idx(s.x, s.y));
  for (const b of sys.bodies) if (b.kind !== 'belt') cells.add(idx(b.x, b.y));
  for (const stn of sys.stations) cells.add(idx(stn.x, stn.y));
  return cells;
}

// One generated system of a sector skeleton, ready for genAnomalies.
function genOf(sec, skel) {
  return genSystem(skel.seed, skel.id, skel.name, systemOptions(sec));
}

function selftestAnomalies(tmp) {
  // --- 300 systems (100 seeds x 3 sectors): every property, every placement rule, all 9 categories
  let propProblem = null, cellProblem = null, nAnoms = 0;
  const cats = new Set();
  for (let seed = 1; seed <= SEEDS; seed++) {
    const gal = genGalaxy(seed * 31 + 5);
    const secs = [gal.sectors[0], gal.sectors[(gal.sectors.length / 2) | 0], gal.sectors[gal.sectors.length - 1]];
    for (const sec of secs) {
      const sys = genOf(sec, sec.systems[0]);
      const cells = occupiedCells(sys), ids = new Set();
      for (const a of genAnomalies(sys, sec, gal.seed, false)) {
        nAnoms++;
        cats.add(a.category);
        if (ids.has(a.id)) propProblem = propProblem || `duplicate anomaly id ${a.id}`;
        ids.add(a.id);
        const p = anomalyProblem(a, sys, sec);
        if (p && !propProblem) propProblem = `seed ${seed} ${sys.id}: ${p}`;
        if (cells.has(idx(a.x, a.y))) cellProblem = cellProblem || `seed ${seed} ${a.id}: shares a cell with a star, body or station`;
        else if (nearStar(sys, a.x, a.y, 3)) cellProblem = cellProblem || `seed ${seed} ${a.id}: within 3 cells of a star`;
        else cells.add(idx(a.x, a.y));
      }
    }
  }
  assert(!propProblem, `${nAnoms} anomalies over 300 systems: unique ids, names, 9 categories, grid cells, real nearId, danger 0-5, faintness, uint32 seed, trap only on distress, reward and null status` + (propProblem ? `: ${propProblem}` : ''));
  assert(!cellProblem, 'no anomaly shares a cell with a star, body, station or another anomaly, and none is within 3 cells of a star' + (cellProblem ? `: ${cellProblem}` : ''));
  assert(cats.size === 9, `all 9 categories appear across the sweep (${cats.size} of 9)`);

  // --- weights follow the sector: Ancient Ruins hold more alien plus historical than Standard
  let arHit = 0, arN = 0, stdHit = 0, stdN = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const gal = genGalaxy(seed * 31 + 5);
    for (const [cls] of [['Ancient Ruins'], ['Standard']]) {
      const sec = gal.sectors.find((s) => s.classification === cls && s.systems.length);
      if (!sec) continue;
      const an = genAnomalies(genOf(sec, sec.systems[0]), sec, gal.seed, false);
      const hits = an.filter((a) => a.category === 'alien' || a.category === 'historical').length;
      if (cls === 'Ancient Ruins') { arHit += hits; arN++; } else { stdHit += hits; stdN++; }
    }
  }
  const arRate = arN ? arHit / arN : 0, stdRate = stdN ? stdHit / stdN : 0;
  assert(arN > 0 && stdN > 0 && arRate > stdRate,
    `Ancient Ruins hold more alien and historical anomalies per system than Standard (${arHit}/${arN} vs ${stdHit}/${stdN})`);

  // --- the start system over 300 seeds: a teaching anomaly, worth 100-250cr, no Shift Drive
  let startBroken = null, nStart = 0;
  for (let seed = 1; seed <= START_SEEDS && !startBroken; seed++) {
    const gal = genWorld(seed * 104729 + 3);
    const sys = findSystem(gal, gal.start.systemId), sec = findSector(gal, gal.start.systemId);
    const an = genAnomalies(sys, sec, gal.seed, true);
    const teach = an.find((a) => (a.category === 'distress' && !a.trap) || a.category === 'wreckage');
    const worth = teach ? rewardValue(teach.reward) : -1;
    nStart++;
    if (!teach || teach.danger > 1 || teach.faintness > 2 || worth < 100 || worth > 250 || teach.reward.modules.some((m) => m.id === 'shift_drive'))
      startBroken = `seed ${seed}: ${teach ? `${teach.category} d${teach.danger} f${teach.faintness} worth ${worth}` : 'no teaching anomaly'}`;
  }
  assert(!startBroken, `over ${nStart} seeds the start system has a teaching anomaly (genuine distress or wreckage, danger <= 1, faintness <= 2, worth 100-250cr, no Shift Drive)` + (startBroken ? `: ${startBroken}` : ''));

  // --- determinism: the same seed gives identical anomalies including rewards, and genSystem is untouched
  const dump = (seed) => {
    const gal = genGalaxy(seed);
    return JSON.stringify(gal.sectors.flatMap((sec) => sec.systems.map((skel) => genAnomalies(genOf(sec, skel), sec, gal.seed, false))));
  };
  assert(ANOMALY_GEN_VERSION === 1 && dump(4242) === dump(4242), 'the same seed gives identical anomalies, rewards included (ANOMALY_GEN_VERSION 1)');
  const sys = genSystem(99, 'A1.C3', 'Same');
  const before = JSON.stringify(sys);
  genAnomalies(sys, { classification: 'Standard', secondary: null, danger: 1, profile: {} }, 99, false);
  assert(sys.version === 2 && JSON.stringify(sys) === before, 'genAnomalies never changes the system and its version stays 2 (SYSTEM_GEN_VERSION)');

  // --- a dead captain's wreck becomes a Wreckage anomaly with its modules, cargo and half its credits
  const wsys = genSystem(555, 'W1.C1', 'Wreck Test', {});
  const wreck = wreckAnomaly(wsys, { shipName: 'Kestrel', x: 20, y: 30, modules: [{ id: 'ion_drive', level: 1 }],
    cargo: [{ id: 'deflector', level: 2 }, { id: 'aux_tank', level: 1 }], credits: 251 }, 1);
  assert(wreck.id === 'W1.C1.A1' && wreck.name === 'Wreck of the Kestrel' && wreck.category === 'wreckage' && wreck.danger === 1 &&
    wreck.faintness === 2 && wreck.nearId === null && wreck.resolved === null && wreck.reward.credits === 125 && wreck.reward.data === 0 &&
    wreck.reward.shiftFuel === 0 && !wreck.reward.charts && !Object.keys(wreck.reward.materials).length && wreck.reward.modules.length === 3 &&
    wreck.seed >= 0 && (wreck.seed >>> 0) === wreck.seed,
    'a dead captain\'s wreck becomes a Wreckage anomaly with the ship\'s modules, the cargo as modules and floor(credits / 2)');

  // --- resources: every one has a value; the anomaly-only pair never appears in deposits
  let leak = null;
  const rnd = mulberry32(9);
  for (const cls of CLASSES) for (let i = 0; i < 300 && !leak; i++) {
    const ds = rollDeposits(rnd, cls, { salvage: 5, alien_artifacts: 5 });
    if (ds.some((d) => d.resource === 'salvage' || d.resource === 'alien_artifacts')) leak = cls;
  }
  assert(RESOURCES.salvage.name === 'Salvaged components' && RESOURCES.salvage.tier === 'special' && RESOURCES.salvage.value === 14 &&
    RESOURCES.alien_artifacts.name === 'Alien artifacts' && RESOURCES.alien_artifacts.tier === 'rare' && RESOURCES.alien_artifacts.value === 60 &&
    RESOURCES.shift_gas.value === 16 && Object.values(RESOURCES).every((r) => typeof r.value === 'number') && !leak,
    'every resource has a value; salvage and alien artifacts exist as anomaly-only resources and never appear in deposits' + (leak ? `: ${leak}` : ''));
}

module.exports = { selftestAnomalies };