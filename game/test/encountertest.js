'use strict';
// VS-003 Part 3 step 3: encounter engine checks. Scripts played to a resolved end and to
// leaving with forced rolls, checks and their shown chance, fights, loot, and the Shift Drive
// reward. The window and key handling are checked in step 4.
const { mulberry32 } = require('../src/util');
const { genGalaxy } = require('../src/galaxygen');
const { ensureSystem } = require('../src/world');
const { newGame, newCaptainGame, captainOf, install, enterSystem } = require('../src/sim');
const { SCRIPTS, FIGHT } = require('../src/encounters');
const { skills, checkInfo, anomalyAt, knownAnomalies, investigateInfo, startEncounter,
  choose, encounterView, closeEncounter } = require('../src/anomalies');

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

const FRESH_REWARD = () => ({ credits: 0, data: 0, shiftFuel: 0, materials: {}, modules: [], charts: false });

// A game with the ship undocked and stopped on (5, 5), standing on a synthetic detected
// anomaly of the given category, so every script can be driven without hunting for one.
let nextTag = 0;
function setup(cat, over = {}) {
  const game = newGame(4242, 'Enc Test', 'Tester');
  const ship = game.ship;
  ship.docked = null; ship.course = null; ship.x = 5; ship.y = 5;
  const a = Object.assign({ id: `T${++nextTag}.A1`, name: `Test ${cat}`, category: cat, x: 5, y: 5, nearId: null,
    danger: 2, faintness: 0, seed: 777, trap: false, resolved: null, reward: FRESH_REWARD() }, over);
  game.g.system.anomalies.push(a);
  game.knowledge.anomalies[a.id] = 'detected';
  return { game, a };
}

// The choices on show this turn, mirroring what the engine shows so a roll can be forced.
function shown(game) {
  const enc = game.encounter, a = anomalyAt(game, game.ship.x, game.ship.y);
  if (enc.enemy) return FIGHT.filter((c) => !c.once || !enc.used[c.label]);
  return SCRIPTS[a.category].scenes[enc.scene].choices.filter((c) => !c.once || !enc.used[c.label]);
}

const labelAt = (game, label) => shown(game).findIndex((c) => c.label === label) + 1;

// A roll function that forces the check of choice n to pass or fail (the roll function is the
// engine's one test hook; there is no test branch in game code).
function force(game, pass) {
  return (n) => {
    const enc = game.encounter, c = shown(game)[n - 1];
    if (!c || !c.check) return 1;
    const info = checkInfo(game, enc, c);
    const skill = skills(game.ship)[c.check.skill] + (c.check.skill === 'Combat' ? 40 * enc.absorbBonus : 0);
    return pass ? Math.max(1, info.difficulty - skill) : Math.max(1, info.difficulty - skill - 1);
  };
}

// Pick choice n with a forced roll; returns the encounter view afterwards.
function pick(game, n, pass) { choose(game, n, force(game, pass)); return encounterView(game); }

// Play a list of [choiceNumber, pass] turns; stops early if the encounter ended or died.
function play(game, turns) {
  for (const [n, pass] of turns) {
    if (!game.encounter || game.encounter.done || game.over) break;
    choose(game, n, force(game, pass));
  }
}

// The play that resolves each script (choice numbers from the encounters.js data).
const RESOLVE_PLAYS = {
  derelict: [[2, true], [1, true]],
  wreckage: [[1, true], [1, true]],
  distress: [[2, false], [1, true]],
  alien: [[2, true], [1, true]],
  scientific: [[2, true]],
  resource: [[2, true]],
  environmental: [[2, true]],
  historical: [[2, false], [1, true]],
};

function selftestChecks() {
  // --- investigateInfo refuses with the right reason: docked, flying, no anomaly, not detected,
  // and already resolved (resolved only counts when this captain detected it)
  const fresh = newGame(99);
  assert(investigateInfo(fresh).reason === 'Undock first.', 'I refuses while docked: Undock first.');
  fresh.ship.docked = null; fresh.ship.x = 5; fresh.ship.y = 5;
  fresh.ship.course = { waypoints: [], route: [] };
  assert(investigateInfo(fresh).reason === 'All stop first.', 'I refuses while flying: All stop first.');
  fresh.ship.course = null;
  assert(investigateInfo(fresh).reason === 'No anomaly here.', 'I refuses with no anomaly on the cell.');
  fresh.g.system.anomalies.push({ id: 'T0.A1', name: 'Hidden', category: 'derelict', x: 5, y: 5, danger: 1,
    faintness: 0, seed: 1, trap: false, resolved: null, reward: FRESH_REWARD() });
  assert(investigateInfo(fresh).reason === 'No anomaly here.', 'I refuses an undetected anomaly: No anomaly here.');
  fresh.knowledge.anomalies['T0.A1'] = 'detected';
  fresh.g.system.anomalies.find((a) => a.id === 'T0.A1').resolved = { by: fresh.captainId, time: 0 };
  assert(investigateInfo(fresh).reason === 'Already resolved by Capt. Captain.', 'I refuses a resolved anomaly: Already resolved by Capt. X.');
  const okSetup = setup('derelict');
  assert(investigateInfo(okSetup.game).ok === true, 'I opens on a detected, unresolved anomaly');

  // --- the shown chance equals the real rate: a forced roll at the threshold passes, one below fails
  startEncounter(okSetup.game);
  const enc = okSetup.game.encounter;
  const scanChoice = shown(okSetup.game)[0];
  const info = checkInfo(okSetup.game, enc, scanChoice);
  const skill = skills(okSetup.game.ship).Sensors;
  assert(info.chance === Math.max(0, Math.min(100, 101 + skill - info.difficulty)),
    `the shown chance ${info.chance}% is clamp(101 + skill - difficulty)`);
  assert(info.pass(info.difficulty - skill) === true && info.pass(info.difficulty - skill - 1) === false,
    'a roll exactly at the threshold passes and one below it fails');
  choose(okSetup.game, 1, () => info.difficulty - skill);
  assert(enc.flags.scanned === true, 'the threshold roll passes in play and sets the scanned flag');
  const c2 = shown(okSetup.game).find((c) => c.label === 'Power down the auxiliary reactor');
  const info2 = checkInfo(okSetup.game, enc, c2);
  const s2 = skills(okSetup.game.ship)[c2.check.skill];
  assert(info2.difficulty === c2.check.difficulty + 8 * okSetup.a.danger - 15, 'the scanned flag lowers every later check by 15');
  choose(okSetup.game, labelAt(okSetup.game, 'Power down the auxiliary reactor'), () => info2.difficulty - s2 - 1);
  assert(enc.scene === 'S1' && !enc.lines[enc.lines.length - 1].includes('powered down'),
    'the roll one below the threshold fails and the choice does not advance');

  // --- derelict: powering the reactor down first gives lower difficulties (and chance) in S2
  // than cutting in live, which adds +20 difficulty and doubles failure damage
  const down = setup('derelict', { danger: 0 });
  startEncounter(down.game);
  choose(down.game, 2, force(down.game, true));
  const downInfo = checkInfo(down.game, down.game.encounter, shown(down.game)[0]);
  const live = setup('derelict', { danger: 0 });
  startEncounter(live.game);
  choose(live.game, 3, () => 1);
  const liveInfo = checkInfo(live.game, live.game.encounter, shown(live.game)[0]);
  assert(downInfo.difficulty === 45 && liveInfo.difficulty === 65 && downInfo.chance === liveInfo.chance + 20,
    `derelict S2: live checks are +20 harder (${liveInfo.difficulty} vs ${downInfo.difficulty}) and the chance drops by 20 (${liveInfo.chance}% vs ${downInfo.chance}%)`);

  // --- each of the 8 non-combat scripts plays to a resolved end (combat is checked apart)
  for (const cat of Object.keys(RESOLVE_PLAYS)) {
    const { game, a } = setup(cat);
    startEncounter(game);
    play(game, RESOLVE_PLAYS[cat]);
    assert(a.resolved && a.resolved.by === game.captainId && game.pending.dockSave === true &&
      game.encounter.done && game.universe.world.history.some((h) => h.text.includes(`salvaged ${a.name}`)),
      `the ${cat} script plays to a resolved end, marks it resolved and asks for a save`);
    closeEncounter(game);
    assert(game.encounter === null, `closeEncounter clears the finished ${cat} encounter`);
  }

  // --- every script can also be left: nothing is resolved, and leaving is a normal choice
  for (const cat of Object.keys(SCRIPTS)) {
    const { game, a } = setup(cat);
    startEncounter(game);
    const leave = cat === 'combat' ? 'Escape' : 'Leave';
    choose(game, labelAt(game, leave), force(game, true));
    assert(game.encounter.done && game.encounter.outcome === 'left' && a.resolved === null,
      `the ${cat} script can be left again, unresolved`);
  }

  // --- the same captain making the same choices in the same anomaly gets the same results
  // (natural rolls, no forcing)
  const run = () => {
    const { game } = setup('derelict');
    startEncounter(game);
    for (let t = 0; t < 4 && game.encounter && !game.encounter.done; t++) choose(game, t % 2 ? 2 : 1);
    return JSON.stringify([game.encounter ? game.encounter.lines : game.ship.hull, game.ship.hull, game.ship.credits]);
  };
  assert(run() === run(), 'the same captain making the same choices gets the same results');
  const kn = setup('derelict');
  assert(knownAnomalies(kn.game).some((a) => a.name === 'Test derelict'), 'knownAnomalies lists the detected anomaly of this system');

  // --- unforced checks match their shown chance: 3000 seeded checks at one difficulty
  const rgSetup = setup('wreckage', { danger: 2 });
  const rg = rgSetup.game;
  rg.g.system.anomalies = rg.g.system.anomalies.filter((x) => x.id !== rgSetup.a.id);
  delete rg.knowledge.anomalies[rgSetup.a.id];
  let passes = 0, shownChance = null;
  for (let i = 0; i < 3000; i++) {
    const a = { id: `U${i}.A1`, name: 'Rate', category: 'wreckage', x: 5, y: 5, nearId: null, danger: 2,
      faintness: 0, seed: 500000 + i, trap: false, resolved: null, reward: FRESH_REWARD() };
    rg.g.system.anomalies.push(a);
    rg.knowledge.anomalies[a.id] = 'detected';
    rg.ship.hull = 100;
    startEncounter(rg);
    if (shownChance === null) shownChance = checkInfo(rg, rg.encounter, shown(rg)[0]).chance;
    choose(rg, 1);
    passes += rg.encounter.lines.some((l) => l.includes('Spin matched')) ? 1 : 0;
    rg.g.system.anomalies.pop();
    delete rg.knowledge.anomalies[a.id];
  }
  const observed = Math.round(passes / 30) / 100 * 100;
  assert(Math.abs(observed - shownChance) <= 4,
    `unforced checks match the shown chance: ${observed}% observed vs ${shownChance}% shown over 3000 seeded checks`);

  // --- end 'resolved' without loot still resolves the anomaly for every captain
  const dl = setup('distress');
  startEncounter(dl.game);
  choose(dl.game, labelAt(dl.game, 'Answer and approach'), () => 1);
  choose(dl.game, labelAt(dl.game, 'Leave them'), () => 1);
  assert(dl.a.resolved && investigateInfo(dl.game).reason === 'Already resolved by Capt. Tester.',
    "'Leave them' resolves the anomaly without loot and I refuses it afterwards");

  // --- death mid-result: the damage kills before the loot, so nothing is looted or resolved
  const rd = setup('resource', { danger: 2 });
  rd.game.ship.hull = 5;
  startEncounter(rd.game);
  choose(rd.game, 2, force(rd.game, false));
  assert(rd.game.over && rd.game.encounter === null && rd.a.resolved === null && rd.game.ship.credits === 400 &&
    captainOf(rd.game).death.cause.includes(rd.a.name),
    'death mid-result ends the captain without looting or resolving the anomaly');
}

// The seeded enemy hit draw of a turn: the check roll is the rng's first draw (forced or not)
// and the attack the second, from seed ^ captain x 7919 ^ turn x 104729 ^ choice x 31.
const hitDraw = (seed, cap, turn, n) => {
  const r = mulberry32((seed ^ cap * 7919 ^ turn * 104729 ^ n * 31) >>> 0);
  r();
  return r();
};

function selftestFights() {
  // --- Fight removes enemy hits; winning applies the script's win result (loot all)
  const f1 = setup('combat');
  startEncounter(f1.game);
  choose(f1.game, 2, () => 1);
  assert(f1.game.encounter.enemy && f1.game.encounter.enemy.name === 'Pirate raiders' &&
    f1.game.encounter.enemy.hits === 2 && f1.game.encounter.enemy.attack === 13,
    'a fight starts with the scene enemy: hits 1 + ceil(danger/2), attack 5 + 4 x danger');
  choose(f1.game, 1, force(f1.game, true));
  assert(f1.game.encounter.enemy.hits === 1, 'Fight removes one enemy hit');
  choose(f1.game, 1, force(f1.game, true));
  assert(!f1.game.encounter.enemy && f1.a.resolved && f1.game.encounter.done,
    'the last hit destroys the enemy and the win result loots and resolves');

  // --- Divert power is offered only once and raises absorb for the rest of the encounter
  const f2 = setup('combat');
  startEncounter(f2.game);
  choose(f2.game, 2, () => 1);
  choose(f2.game, 3, force(f2.game, true));
  assert(f2.game.encounter.absorbBonus === 0.2 && !shown(f2.game).some((c) => c.label === 'Divert power to shields'),
    'Divert power raises absorb by 0.2 and is not offered again');

  // --- Evasive halves the damage of this turn's enemy hit only: same seed, same turn, evade
  // vs no evade, and the turn after a successful evade the enemy is back to 60% and full damage
  let seed = 0;
  for (let s = 1; s <= 999 && !seed; s++) if (hitDraw(s, 1, 2, 2) < 0.3 && hitDraw(s, 1, 3, 1) < 0.6) seed = s;
  assert(seed > 0, 'found an anomaly seed whose turn-2 draw hits under 0.3 and turn-3 draw under 0.6');
  const ev = setup('combat', { seed });
  startEncounter(ev.game);
  choose(ev.game, 2, () => 1);
  const hullBefore = ev.game.ship.hull;
  choose(ev.game, 2, force(ev.game, true));
  const evaded = hullBefore - ev.game.ship.hull;
  choose(ev.game, 1, force(ev.game, true));
  const afterEvade = hullBefore - ev.game.ship.hull - evaded;
  const noEv = setup('combat', { seed });
  startEncounter(noEv.game);
  choose(noEv.game, 2, () => 1);
  const hull2 = noEv.game.ship.hull;
  choose(noEv.game, 2, force(noEv.game, false));
  assert(evaded === 6.5 && afterEvade === 13 && hull2 - noEv.game.ship.hull === 13,
    `a successful evade halves this turn's hit (${evaded} vs ${hull2 - noEv.game.ship.hull}) and lasts one attack (next: ${afterEvade})`);

  // --- Escape ends the fight without loot and leaves the anomaly unresolved
  const f3 = setup('combat');
  startEncounter(f3.game);
  choose(f3.game, 2, () => 1);
  choose(f3.game, 4, force(f3.game, true));
  assert(f3.game.encounter.done && f3.game.encounter.outcome === 'escaped' && f3.a.resolved === null && f3.game.ship.credits === 400,
    'Escape ends the fight without loot and leaves the anomaly unresolved');

  // --- a fight the player loses ends in captainLost with the anomaly named in the cause
  const f4 = setup('combat', { danger: 5 });
  startEncounter(f4.game);
  choose(f4.game, 2, () => 1);
  for (let t = 0; t < 20 && f4.game.encounter && !f4.game.over; t++) choose(f4.game, 4, force(f4.game, false));
  assert(f4.game.over && f4.game.encounter === null && captainOf(f4.game).status === 'dead' &&
    captainOf(f4.game).death.cause.includes(f4.a.name),
    'a lost fight calls captainLost with the anomaly named in the cause and closes the window');
}

const chartedCount = (game) => Object.values(game.knowledge.sectors).filter((s) => s === 'charted' || s === 'explored').length;

function selftestLoot() {
  // --- loot 'all' grants exactly the stored reward, caps Shift Fuel and materials, puts the
  // modules in cargo, charts the sectors within 2, and says what was lost for lack of room
  const { game, a } = setup('scientific', { reward: { credits: 100, data: 40, shiftFuel: 3,
    materials: { salvage: 2 }, modules: [{ id: 'deflector', level: 1 }, { id: 'aux_tank', level: 2 }], charts: true } });
  game.ship.shiftFuel = 2;
  game.ship.materials.exotic_gases = 19;
  const chartedBefore = chartedCount(game);
  startEncounter(game);
  choose(game, 1, force(game, true));
  const s = game.ship;
  assert(s.credits === 500 && s.surveyValue === 40 && s.surveys === 1 && s.shiftFuel === 5 && s.materials.salvage === 1 &&
    s.cargo.filter((m) => m.id === 'deflector').length === 2 && s.cargo.filter((m) => m.id === 'aux_tank').length === 1 &&
    chartedCount(game) > chartedBefore && a.resolved && a.resolved.by === game.captainId,
    'loot all grants exactly the stored reward; modules go to cargo and charts cover nearby sectors');
  assert(game.log.some((l) => l.msg.includes('Lost for lack of room') && l.msg.includes('1 unit of materials (hold full)')),
    'the result line says what was lost for lack of room, with the right unit count (1 unit)');
  const other = newCaptainGame(game.universe, 'Other');
  assert(other.g.system.anomalies.find((x) => x.id === a.id).resolved.by === game.captainId,
    'the anomaly is marked resolved for every captain');

  // --- Shift Fuel loot is capped at the tank capacity
  const cap = setup('scientific', { reward: Object.assign(FRESH_REWARD(), { shiftFuel: 5 }) });
  cap.game.ship.shiftFuel = 7;
  startEncounter(cap.game);
  choose(cap.game, 1, force(cap.game, true));
  assert(cap.game.ship.shiftFuel === 8 && cap.game.log.some((l) => l.msg.includes('tank full')),
    'Shift Fuel loot is capped at the tank capacity');

  // --- loot 'half' floors every amount and keeps every other module (one damaged in the breach)
  const half = setup('wreckage', { reward: { credits: 101, data: 41, shiftFuel: 3, materials: { salvage: 3 },
    modules: [{ id: 'deflector', level: 1 }, { id: 'aux_tank', level: 2 }, { id: 'fuel_scoop', level: 1 }], charts: false } });
  startEncounter(half.game);
  play(half.game, [[1, true], [1, false]]);
  const h = half.game.ship;
  assert(h.credits === 450 && h.surveyValue === 20 && h.shiftFuel === 1 && h.materials.salvage === 1 &&
    h.cargo.filter((m) => m.id === 'deflector').length === 2 && h.cargo.filter((m) => m.id === 'fuel_scoop').length === 1 &&
    h.cargo.filter((m) => m.id === 'aux_tank').length === 0 && half.game.log.some((l) => l.msg.includes('1 module(s) (damaged')), 
    'loot half floors every amount and keeps every other module (indices 0, 2, ...), saying how many were lost');
}

// --- a 100-seed sweep finds an alien, derelict or historical anomaly holding a Shift Drive,
// and looting it gives a Shift Drive that installs in the SHIFT slot
function selftestDrive() {
  let find = null;
  for (let seed = 1; seed <= 100 && !find; seed++) {
    const gal = genGalaxy(seed);
    for (const sec of gal.sectors) for (const skel of sec.systems) {
      const sys = ensureSystem(gal, skel.id);
      const a = (sys.anomalies || []).find((x) => ['alien', 'derelict', 'historical'].includes(x.category) &&
        x.reward.modules.some((m) => m.id === 'shift_drive'));
      if (a) { find = { seed, sysId: sys.id, id: a.id, cat: a.category }; break; }
    }
  }
  assert(find, 'a 100-seed sweep finds an alien, derelict or historical anomaly holding a Shift Drive');
  if (!find) return;
  const game = newGame(find.seed, 'Drive Test', 'Driver');
  enterSystem(game, find.sysId);
  const a = game.g.system.anomalies.find((x) => x.id === find.id);
  game.knowledge.anomalies[a.id] = 'detected';
  game.ship.docked = null; game.ship.course = null; game.ship.x = a.x; game.ship.y = a.y;
  startEncounter(game);
  play(game, RESOLVE_PLAYS[find.cat]);
  const cargoIdx = game.ship.cargo.findIndex((m) => m.id === 'shift_drive');
  assert(cargoIdx >= 0 && a.resolved, 'looting the anomaly gives a Shift Drive in cargo');
  install(game, 'shift', cargoIdx);
  assert(game.ship.slots.shift.id === 'shift_drive', 'the looted Shift Drive installs in the SHIFT slot');
}

function selftestEncounters() {
  selftestChecks();
  selftestFights();
  selftestLoot();
  selftestDrive();
}

module.exports = { selftestEncounters };
