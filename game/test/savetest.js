'use strict';
// VS-003 Part 3 step 6 checks: anomaly knowledge, the resolved state and station demand survive
// save and load, and a Part 2 save (v3, no knowledge.anomalies, systems without anomalies) loads
// and plays. Encounter state is never saved.
const fs = require('fs');
const path = require('path');
const { saveUniverse, loadUniverse, readSave, serializeUniverse } = require('../src/saves');
const { newGame, reveal, update } = require('../src/sim');
const { genWorld, ensureSystem } = require('../src/world');
const { ANOMALY_GEN_VERSION } = require('../src/anomalygen');

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// Write save data into a fresh folder under tmp, ready for loadUniverse.
function putSave(tmp, folder, data) {
  const dir = path.join(tmp, 'saves', folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'universe.json'), JSON.stringify(data));
}

// Strip everything Part 3 added from save data: knowledge.anomalies, system anomalies and
// anomalyGen, and every wreck's anomalyId, so the JSON looks like a Part 2 save.
function stripPart3(data) {
  delete data.captain.knowledge.anomalies;
  for (const sec of data.universe.world.galaxy.sectors) for (const sys of sec.systems) {
    delete sys.anomalies; delete sys.anomalyGen;
  }
  for (const w of data.universe.world.wrecks) delete w.anomalyId;
  return data;
}

function selftestSaves(tmp) {
  // --- (a) round trip: knowledge, resolved state and station demand come back unchanged
  let game = null, a1 = null, a2 = null;
  for (let s = 1; s <= 60 && !game; s++) {
    const gm = newGame(s * 97 + 3, 'Save Test', 'Round Tripper');
    if (gm.g.system.anomalies.length < 2) continue;
    game = gm; a1 = gm.g.system.anomalies[0]; a2 = gm.g.system.anomalies[1];
  }
  assert(game, 'found a start system with at least two anomalies');
  game.ship.docked = null;
  game.ship.x = a1.x; game.ship.y = a1.y;
  reveal(game);
  assert(game.knowledge.anomalies[a1.id] === 'detected', 'the anomaly next to the ship is detected');
  a2.resolved = { by: game.captainId, time: 12.5 };
  const stn = game.g.stations[0];
  stn.demand = { salvage: 4 };
  stn.demandAt = { salvage: 1234 };
  assert(saveUniverse(tmp, game) === null, 'the game with anomaly knowledge, a resolved stamp and demand saves');
  const back = loadUniverse(tmp, game.universe.folder);
  assert(JSON.stringify(back.knowledge.anomalies) === JSON.stringify(game.knowledge.anomalies),
    'detected anomaly knowledge survives save and load');
  const bsys = back.g.system;
  assert(JSON.stringify(bsys.anomalies.find((a) => a.id === a2.id).resolved) === JSON.stringify({ by: game.captainId, time: 12.5 }),
    'the resolved stamp of an anomaly survives save and load');
  const bstn = back.g.stations[0];
  assert(JSON.stringify(bstn.demand) === '{"salvage":4}' && JSON.stringify(bstn.demandAt) === '{"salvage":1234}',
    'station demand and demandAt survive save and load');

  // --- (b) a Part 2 save loads: anomalies regenerate, wrecks convert, detection and time run
  let pgame = null;
  for (let s = 1; s <= 60 && !pgame; s++) {
    const gm = newGame(s * 131 + 7, 'Part Two', 'Old Hand');
    if (!gm.g.system.anomalies.some((a) => a.category === 'distress')) pgame = gm; // no beacon: knowledge stays {} on load
  }
  assert(pgame, 'found a galaxy whose start system holds no distress beacon');
  const pgal = pgame.universe.world.galaxy, pstart = pgame.g.system;
  pgame.universe.world.wrecks.push({ systemId: pstart.id, x: 5, y: 5, captainId: 99, captainName: 'Old',
    shipName: 'Ghost', time: 0, modules: [{ id: 'deflector', level: 1 }], cargo: [], credits: 99, salvaged: false });
  ensureSystem(pgal, pstart.id, pgame.universe.world.wrecks); // converts the wreck, giving it an anomalyId to strip
  const freshGal = genWorld(pgame.seed), freshSys = ensureSystem(freshGal, pstart.id);
  const nFresh = freshSys.anomalies.length;
  const data = stripPart3(JSON.parse(JSON.stringify(serializeUniverse(pgame, new Date(0).toISOString()))));
  putSave(tmp, 'parttwo', data);
  const pback = loadUniverse(tmp, 'parttwo');
  assert(!Object.keys(pback.knowledge.anomalies).length, 'a Part 2 save loads with knowledge.anomalies = {}');
  const pbsys = pback.g.system;
  assert(pbsys.anomalyGen === ANOMALY_GEN_VERSION && pbsys.anomalies.length === nFresh + 1 &&
    JSON.stringify(pbsys.anomalies.slice(0, nFresh)) === JSON.stringify(freshSys.anomalies),
    'the current system regains exactly the anomalies fresh generation gives');
  const pw = pback.universe.world.wrecks[0];
  assert(pw.anomalyId && pbsys.anomalies.some((a) => a.id === pw.anomalyId && a.name === 'Wreck of the Ghost'),
    'a wreck saved without anomalyId becomes an anomaly when its system loads');
  pback.ship.docked = null;
  pback.ship.x = freshSys.anomalies[0].x; pback.ship.y = freshSys.anomalies[0].y;
  reveal(pback);
  assert(pback.knowledge.anomalies[freshSys.anomalies[0].id] === 'detected', 'reveal() detects anomalies in a loaded Part 2 system');
  let perr = null;
  for (let i = 0; i < 100; i++) { try { update(pback, 0.05); } catch (e) { perr = e.message; break; } }
  assert(!perr, 'update() runs for a few seconds on a loaded Part 2 save without error' + (perr ? `: ${perr}` : ''));

  // --- a loaded Part 2 captain detects its system's distress beacons on load
  let dist = null;
  for (const sec of pgal.sectors) {
    dist = sec.systems.map((s) => (ensureSystem(pgal, s.id).anomalies.some((a) => a.category === 'distress') ? s.id : null)).find(Boolean);
    if (dist) break;
  }
  assert(dist, 'found a system with a distress beacon');
  const data2 = JSON.parse(JSON.stringify(data));
  data2.captain.systemId = dist;
  putSave(tmp, 'parttwodistress', data2);
  const dback = loadUniverse(tmp, 'parttwodistress');
  assert(dback.g.system.id === dist && Object.keys(dback.knowledge.anomalies).length > 0 &&
    dback.knowledge.anomalies[dback.g.system.anomalies.find((a) => a.category === 'distress').id] === 'detected' &&
    dback.log.some((l) => l.msg.startsWith('Sensors: anomaly detected')),
    'a loaded Part 2 captain detects the distress beacons of its system');

  // --- (c) encounter state is not saved
  game.encounter = { id: a2.id, scene: 'derelict1' };
  assert(saveUniverse(tmp, game) === null, 'a game saves while an encounter is open');
  const dump = JSON.stringify(readSave(tmp, game.universe.folder));
  const eback = loadUniverse(tmp, game.universe.folder);
  assert(!dump.includes('"encounter"') && eback.encounter === undefined,
    'a save made while an encounter is open does not store game.encounter');
}

module.exports = { selftestSaves };
