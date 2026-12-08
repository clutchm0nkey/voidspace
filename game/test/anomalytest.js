'use strict';
// VS-003 Part 3 checks, steps 1 and 2: anomaly generation and determinism, then storing, the
// stored-system backfill, sensor detection and wrecks. The encounter engine is checked in step 3.
const { mulberry32 } = require('../src/util');
const { RESOURCES, rollDeposits } = require('../src/resources');
const { CATALOG, buyPrice, shipStats } = require('../src/catalog');
const { T, inb, idx, nearStar } = require('../src/galaxy');
const { genSystem } = require('../src/systemgen');
const { genGalaxy, systemOptions } = require('../src/galaxygen');
const { genWorld, findSystem, findSector, ensureSystem } = require('../src/world');
const { enterSystem, newGame, newCaptainGame, captainLost, reveal, update } = require('../src/sim');
const { ANOMALY_GEN_VERSION, CATEGORIES, genAnomalies, wreckAnomaly } = require('../src/anomalygen');
const { startEncounter, choose, encounterView } = require('../src/anomalies');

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

  // --- step 2: the stored-system backfill, including the start system generated in genWorld
  const bg = genWorld(777);
  const bskel = bg.sectors.flatMap((s) => s.systems).find((s) => s.id !== bg.start.systemId);
  const freshDump = JSON.stringify(ensureSystem(bg, bskel.id));
  delete bskel.anomalies; delete bskel.anomalyGen;
  ensureSystem(bg, bskel.id);
  assert(bskel.anomalyGen === ANOMALY_GEN_VERSION && JSON.stringify(bskel) === freshDump,
    'a stored system with its anomalies and anomalyGen deleted gets exactly what fresh generation gives');
  const bstart = ensureSystem(bg, bg.start.systemId);
  assert(Array.isArray(bstart.anomalies) && bstart.anomalyGen === ANOMALY_GEN_VERSION && bstart.anomalies.length >= 1,
    'the start system, generated in genWorld, is covered by the backfill and keeps its teaching anomaly');

  // --- a new captain starts knowing no anomalies
  let ng = null;
  for (let s = 1; s <= 50 && !ng; s++) {
    const gm = newGame(s * 3571 + 11);
    if (gm.knowledge.anomalies && !Object.keys(gm.knowledge.anomalies).length) ng = gm;
  }
  assert(ng, 'a new captain knows no anomalies (knowledge.anomalies starts empty)');

  // --- faint anomaly detection: driven by placing the ship just outside and just inside the range
  const faintSpot = (gm) => {
    const gal = gm.universe.world.galaxy;
    for (const sec of gal.sectors) for (const s of sec.systems) {
      const sys = ensureSystem(gal, s.id);
      for (const a of sys.anomalies || []) {
        if (a.faintness !== 2) continue;
        const r = Math.max(1, shipStats(gm.ship).radius - a.faintness);
        for (const sgn of [1, -1]) {
          const inc = { x: a.x + sgn * r, y: a.y }, outc = { x: a.x + sgn * (r + 1), y: a.y };
          if (!inb(inc.x, inc.y) || !inb(outc.x, outc.y)) continue;
          enterSystem(gm, sys.id);
          const tl = gm.g.tiles;
          if (tl[idx(inc.x, inc.y)] !== T.NEBULA && tl[idx(outc.x, outc.y)] !== T.NEBULA) return { sys, a, inc, outc };
        }
      }
    }
    return null;
  };
  let dgame = null, dspot = null;
  for (const seed of [4242, 7, 99, 1234, 55555]) {
    const gm = newGame(seed);
    dspot = faintSpot(gm);
    if (dspot) { dgame = gm; break; }
  }
  assert(dspot, 'found a faint anomaly with free cells just inside and outside its detection range');
  enterSystem(dgame, dspot.sys.id);
  const dship = dgame.ship;
  dship.docked = null;
  dship.x = dspot.outc.x; dship.y = dspot.outc.y;
  reveal(dgame);
  assert(!dgame.knowledge.anomalies[dspot.a.id], 'a faint anomaly is not detected from just outside max(1, radius - faintness)');
  dship.x = dspot.inc.x; dship.y = dspot.inc.y;
  reveal(dgame);
  assert(dgame.knowledge.anomalies[dspot.a.id] === 'detected' && dgame.log.some((l) => l.msg.startsWith('Sensors: anomaly detected')),
    'the same anomaly is detected from just inside its range, with a sensor log line');

  // --- a distress beacon is detected on entering its system
  const dgal = dgame.universe.world.galaxy;
  let dst = null;
  for (const sec of dgal.sectors) for (const s of sec.systems) {
    const a = (ensureSystem(dgal, s.id).anomalies || []).find((x) => x.category === 'distress');
    if (a) { dst = { id: s.id, a }; break; }
    if (dst) break;
  }
  assert(dst, 'found a system with a distress beacon');
  const beacon = newCaptainGame(dgame.universe, 'Beacon Tester');
  enterSystem(beacon, dst.id);
  assert(beacon.knowledge.anomalies[dst.a.id] === 'detected' && beacon.log.some((l) => l.msg.startsWith('Sensors: anomaly detected')),
    'a distress beacon is detected on entering its system');

  // --- a captain's death leaves a Wreckage anomaly the next captain can detect
  const dw = newGame(31337, 'Wreck World', 'Old Salt');
  const dwStn = dw.g.start, dwShip = dw.ship;
  dwShip.cargo.push({ id: 'deflector', level: 1 }); // known cargo the wreck must hold
  const expModules = Object.values(dwShip.slots).filter(Boolean).length + dwShip.cargo.length;
  const expCredits = Math.floor(dwShip.credits / 2);
  dwShip.docked = null; dwShip.x = dwStn.x; dwShip.y = dwStn.y;
  captainLost(dw, 'test');
  const pwreck = dw.universe.world.wrecks[dw.universe.world.wrecks.length - 1];
  const pwa = dw.g.system.anomalies.find((a) => a.id === pwreck.anomalyId);
  assert(pwreck.anomalyId && pwa && pwa.category === 'wreckage' && pwa.name === `Wreck of the ${pwreck.shipName}` && pwa.danger === 1 &&
    pwa.faintness === 2 && pwa.reward.modules.length === expModules && pwa.reward.credits === expCredits && !Object.keys(pwa.reward.materials).length,
    "a captain's death creates a Wreckage anomaly holding the dead ship's modules and cargo and half its credits");
  const nextCap = newCaptainGame(dw.universe, 'Next');
  assert(nextCap.knowledge.anomalies[pwa.id] === 'detected', 'the next captain detects the wreck at the start station');

  // --- the next captain plays the wreck and receives exactly the dead ship's modules and half its credits
  const ncShip = nextCap.ship;
  const deadMods = pwa.reward.modules.map((m) => `${m.id}:${m.level}`).sort();
  const ncBefore = ncShip.cargo.length, ncCr = ncShip.credits;
  ncShip.docked = null; ncShip.course = null; ncShip.x = pwa.x; ncShip.y = pwa.y;
  reveal(nextCap);
  startEncounter(nextCap);
  const wreckPick = (label) => encounterView(nextCap).choices.findIndex((c) => c.label === label) + 1;
  choose(nextCap, wreckPick('Match its spin'), () => 100);
  choose(nextCap, wreckPick('Salvage carefully'), () => 100);
  const ncGained = ncShip.cargo.slice(ncBefore).map((m) => `${m.id}:${m.level}`).sort();
  assert(JSON.stringify(ncGained) === JSON.stringify(deadMods) && ncShip.credits === ncCr + pwa.reward.credits &&
    pwa.resolved && pwa.resolved.by === nextCap.captainId,
    'the next captain plays the wreck: cargo gains exactly the dead ship\'s modules and cargo modules, and half its credits are paid');

  // --- a wreck saved without anomalyId (Part 2) becomes an anomaly when its system loads
  const pgame = newGame(2024, 'Part Two', 'Old Timer');
  const pgal = pgame.universe.world.galaxy, psys = pgal.sectors[0].systems[0];
  ensureSystem(pgal, psys.id);
  const pBefore = psys.anomalies.length;
  const p2wreck = { systemId: psys.id, x: 5, y: 5, captainId: 99, captainName: 'Old', shipName: 'Ghost', time: 0,
    modules: [{ id: 'deflector', level: 1 }], cargo: [], credits: 99, salvaged: false };
  pgame.universe.world.wrecks.push(p2wreck);
  ensureSystem(pgal, psys.id, pgame.universe.world.wrecks);
  const p2a = psys.anomalies[pBefore];
  assert(psys.anomalies.length === pBefore + 1 && p2wreck.anomalyId === p2a.id && p2a.name === 'Wreck of the Ghost' && p2a.reward.credits === 49,
    'a wreck saved without anomalyId becomes an anomaly when its system loads');

  // --- game time does not advance while an encounter is open
  const du = newGame(555);
  du.encounter = { id: 'test' };
  const duT = du.time, duU = du.universe.time;
  update(du, 1);
  assert(du.time === duT && du.universe.time === duU, 'update does not advance time while game.encounter is set');
  du.encounter = null;
  update(du, 1);
  assert(du.time > duT && du.universe.time > duU, 'time advances again once the encounter is closed');

  // --- a distress trap: answering starts the ambush fight, and winning takes half and resolves it
  let tg = null, ta = null;
  for (let seed = 1; seed <= 300 && !tg; seed++) {
    const g3 = newGame(seed, 'Trap World', 'Trap Tester');
    const a3 = (g3.g.system.anomalies || []).find((x) => x.category === 'distress');
    if (a3) { a3.trap = true; tg = g3; ta = a3; }
  }
  assert(tg, 'found a distress anomaly to turn into a trap');
  const tShip = tg.ship;
  tShip.docked = null; tShip.course = null; tShip.x = ta.x; tShip.y = ta.y;
  tg.knowledge.anomalies[ta.id] = 'detected';
  const tCr = tShip.credits, tFuel = tShip.shiftFuel;
  startEncounter(tg);
  choose(tg, encounterView(tg).choices.findIndex((c) => c.label === 'Answer and approach') + 1, () => 100);
  assert(tg.encounter.enemy && tg.encounter.enemy.name === 'Pirate ambushers' &&
    encounterView(tg).choices.map((c) => c.label).join('|') === 'Fight|Evasive manoeuvres|Divert power to shields|Escape',
    'a distress trap: Answer and approach starts a fight with the Pirate ambushers, and the window shows the four fight choices');
  let tGuard = 0;
  while (tg.encounter.enemy && !tg.over && tGuard++ < 20) choose(tg, 1, () => 100);
  assert(ta.resolved && tg.encounter.done && !tg.over &&
    tShip.credits === tCr + Math.floor(ta.reward.credits / 2) &&
    tShip.shiftFuel === Math.min(shipStats(tShip).shiftCap, tFuel + Math.floor(ta.reward.shiftFuel / 2)),
    'winning the ambush takes half the reward (credits and Shift Fuel floored) and resolves the anomaly');
}

module.exports = { selftestAnomalies };