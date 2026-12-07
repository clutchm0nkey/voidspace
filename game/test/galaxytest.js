'use strict';
// VS-003 Part 2 checks: galaxy and sectors, factions, knowledge, the Sector and Galaxy maps,
// Shift travel and the three routes to Shift Fuel. Generation rules are swept over 100 seeds.
const fs = require('fs');
const path = require('path');
const { mulberry32 } = require('../src/util');
const { mod, shipStats } = require('../src/catalog');
const { T, idx } = require('../src/galaxy');
const { genSystem } = require('../src/systemgen');
const { GALAXY_SIZES, SECTOR_CLASSES, systemOptions } = require('../src/galaxygen');
const { genWorld, ensureSystem, findSystem, findSector } = require('../src/world');
const { newGame, newCaptainGame, captainLost, enterSystem, chartSector, enterCell, engage, update, sectorState, systemState, dock } = require('../src/sim');
const { buyShiftFuel, refine, synthesise, repair, buyCharts } = require('../src/stations');
const { jumpInfo, jump, emergencyTow } = require('../src/travel');
const { saveUniverse, loadUniverse, listUniverses } = require('../src/saves');
const { newState, enterGame } = require('../src/menus');
const { render } = require('../src/render');
const { handleKey } = require('../src/input');

const SEEDS = 100;
const NL = String.fromCharCode(10), ESC = String.fromCharCode(27);
const STATES = ['controlled', 'contested', 'neutral', 'unclaimed', 'abandoned', 'hostile'];

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// The first broken galaxy rule, or null.
function galaxyProblem(gal) {
  const { w, h } = gal.size, ids = new Set();
  if (gal.sectors.length !== w * h) return 'wrong sector count';
  for (const s of gal.sectors) {
    if (ids.has(s.id)) return `duplicate sector ${s.id}`;
    ids.add(s.id);
    if (!s.name || !SECTOR_CLASSES[s.classification] || !s.profile || s.danger < 0 || s.danger > 5) return `sector ${s.id} lacks properties`;
    if (!['controlled', 'contested', 'unclaimed'].includes(s.state)) return `sector ${s.id} state ${s.state}`;
    if (s.state === 'contested' && !gal.sectors.some((n) => Math.abs(n.x - s.x) + Math.abs(n.y - s.y) === 1 && n.owner === s.contestedBy)) return `${s.id} contested away from a border`;
    const pos = new Set();
    for (const sys of s.systems) {
      if (sys.gx < 0 || sys.gy < 0 || sys.gx >= gal.sectorGrid.w || sys.gy >= gal.sectorGrid.h || pos.has(sys.gx + ',' + sys.gy)) return `bad position ${sys.id}`;
      pos.add(sys.gx + ',' + sys.gy);
      if (!STATES.includes(sys.state)) return `system ${sys.id} state ${sys.state}`;
      if (['controlled', 'hostile', 'contested'].includes(sys.state) && !gal.factions.some((f) => f.id === sys.owner)) return `system ${sys.id} has no owner`;
    }
    if (s.systems.length >= gal.sectorGrid.w * gal.sectorGrid.h) return `${s.id} has no empty positions`;
  }
  for (const f of gal.factions) {
    for (const k of ['id', 'name', 'letter', 'classification', 'government', 'economy', 'strength', 'military', 'interests', 'attitude', 'relations']) if (f[k] === undefined) return `faction ${f.id} lacks ${k}`;
    const mine = gal.sectors.filter((s) => s.owner === f.id);
    if (!mine.length) continue;
    const seen = new Set([mine[0].id]), q = [mine[0]];
    while (q.length) {
      const c = q.pop();
      for (const n of mine) if (!seen.has(n.id) && Math.abs(n.x - c.x) + Math.abs(n.y - c.y) === 1) { seen.add(n.id); q.push(n); }
    }
    if (seen.size !== mine.length) return `${f.name} territory is not connected`;
  }
  return null;
}

function selftestGalaxy(tmp) {
  // --- generation over 100 seeds
  let problem = null, flat = 0, fewFactions = 0, badFill = 0, denseDanger = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const gal = genWorld(seed * 31 + 5);
    problem = problem || (galaxyProblem(gal) && `seed ${seed}: ${galaxyProblem(gal)}`);
    const counts = gal.sectors.map((s) => s.systems.length);
    if (new Set(gal.sectors.map((s) => s.classification)).size < 3 || Math.max(...counts) - Math.min(...counts) < 3) flat++;
    if (gal.factions.length < 4) fewFactions++;
    const cells = gal.sectorGrid.w * gal.sectorGrid.h;
    badFill += gal.sectors.filter((s) => s.systems.length < cells * 0.5 || s.systems.length > cells * 0.7).length;
    const avg = (ss) => ss.reduce((a, s) => a + s.systems.length, 0) / (ss.length || 1);
    const safe = gal.sectors.filter((s) => s.danger <= 1), risky = gal.sectors.filter((s) => s.danger >= 3);
    if (safe.length && risky.length && avg(risky) >= avg(safe)) denseDanger++;
  }
  assert(!problem, `${SEEDS} galaxies: unique sectors with all properties, valid ownership, connected faction territory, contested only on borders` + (problem ? `: ${problem}` : ''));
  assert(!fewFactions, 'every 5 x 5 galaxy has at least 4 factions with name, classification, government, strength, interests, attitude and relations');
  assert(!badFill, 'every sector fills 50-70% of its system positions');
  assert(!denseDanger, 'dangerous sectors hold fewer systems than safe ones, on average in every galaxy');
  assert(!flat, 'no galaxy is uniform: several classifications and dense and sparse sectors in every one');
  for (const size of [...GALAXY_SIZES, { w: 3, h: 7 }]) {
    const gal = genWorld(77, size);
    assert(gal.sectors.length === size.w * size.h && !galaxyProblem(gal), `a ${size.w} x ${size.h} galaxy generates and passes every rule`);
  }
  assert(JSON.stringify(genWorld(4242, GALAXY_SIZES[1])) === JSON.stringify(genWorld(4242, GALAXY_SIZES[1])), 'the same seed reproduces the same galaxy');

  // --- sector classification shapes resources
  const share = (cls, res) => {
    const sec = { classification: cls, secondary: null, profile: { ...SECTOR_CLASSES[cls].profile } };
    let hit = 0, all = 0;
    for (let s = 1; s <= 200; s++) for (const b of genSystem(s * 977, 'X1.A1', 'Probe', systemOptions(sec)).bodies) { all++; if (b.deposits.some((d) => d.resource === res)) hit++; }
    return hit / all;
  };
  const [mine, std] = [share('Mining', 'rare_metals'), share('Standard', 'rare_metals')];
  assert(mine > std * 1.2, `Mining sectors hold more rare metals than Standard ones (${(mine * 100).toFixed(1)}% vs ${(std * 100).toFixed(1)}% of bodies)`);

  // --- lazy generation is the same whenever it happens
  const ga = genWorld(9001), gb = genWorld(9001);
  const ids = ga.sectors.flatMap((s) => s.systems).filter((s) => !s.generated).map((s) => s.id);
  ensureSystem(ga, ids[5]);
  ids.slice(0, 5).forEach((id) => ensureSystem(gb, id));
  ensureSystem(gb, ids[5]);
  assert(JSON.stringify(findSystem(ga, ids[5])) === JSON.stringify(findSystem(gb, ids[5])), 'a system generated later is identical, whatever was generated before it');

  // --- knowledge at the start; maps
  const st = mkState(tmp, 'maps');
  const game = newGame(12345, 'Map Test', 'Mo');
  enterGame(st, game);
  const gal = game.universe.world.galaxy, home = findSector(gal, game.systemId);
  assert(sectorState(game, home.id) === 'explored' && gal.sectors.filter((s) => sectorState(game, s.id) === 'detected').length >= 3 &&
    home.systems.every((s) => systemState(game, s) !== 'unknown'), 'a captain starts with the home sector explored, its systems known and the neighbours detected');
  handleKey(st, '5', { name: '5' });
  const gmap = render(st, 80, 24).toPlain();
  assert(st.ui.view === 'galaxy' && gmap.includes('@') && gmap.includes('?') && gmap.includes('. ') && gmap.includes('= contested'), 'the Galaxy map marks you, unknown and detected sectors, with a legend');
  handleKey(st, '4', { name: '4' });
  const smap = render(st, 80, 24).toPlain();
  assert(st.ui.view === 'sector' && smap.includes('@') && smap.includes('No Shift Drive installed') === false && smap.includes('You are here'), 'the Sector map shows the systems of your sector');
  const other = home.systems.find((s) => s.id !== game.systemId);
  st.ui.secCur = { x: other.gx, y: other.gy };
  assert(render(st, 80, 24).toPlain().includes('No Shift Drive installed'), 'without a Shift Drive the Sector map says why a system cannot be reached');
  handleKey(st, '1', { name: '1' });
  for (let i = 0; i < 12; i++) game.log.push({ msg: i < 11 ? `filler ${i}` : 'Arrived at the test marker.', style: '' });
  const rows = (w, h) => render(st, w, h).toPlain().split(NL), tall = rows(100, 32), short = rows(80, 24);
  assert(tall[21].includes('LOG') && tall[22].includes('filler 3') && tall[30].includes('test marker') && /Q:menu/.test(tall[31]) &&
    short[18].includes('LOG') && short[19].includes('filler 8') && short[22].includes('test marker') && /Q:menu/.test(short[23]),
    'the log shows 9 lines on a 32-row terminal (4 at 24 rows), and the help line keeps its own row');
  const ansi = render(st, 80, 24).toAnsi(), lastRow = ansi.slice(ansi.lastIndexOf(ESC + '[24;1H') + 7).split(ESC).map((p, i) => (i ? p.replace(/^\[[0-9;]*m/, '') : p)).join('');
  assert(lastRow.length === 79, 'the bottom-right cell is never written, so consoles do not scroll the screen');
  const big = mkState(tmp, 'big');
  enterGame(big, newGame(5, 'Big', 'Bea', GALAXY_SIZES[2]));
  handleKey(big, '5', { name: '5' });
  for (let i = 0; i < 20; i++) handleKey(big, 'down', { name: 'down' });
  const bigText = render(big, 80, 24).toPlain();
  assert(bigText.split('\n').length === 24 && bigText.split('\n').every((l) => l.length <= 80) && bigText.includes(' 15 '), 'a 15 x 15 Galaxy map fits 80 x 24 and scrolls to its last row');

  // --- Shift travel: every refusal reason, then a real jump and back
  const ship = game.ship, why = () => jumpInfo(game, other.id).reason;
  assert(/No Shift Drive/.test(why()), 'no jump is possible without a Shift Drive');
  ship.slots.shift = mod('shift_drive', 1);
  ship.slots.shift.on = false;
  assert(/powered off/.test(why()), 'a powered-off drive is reported');
  ship.slots.shift.on = true;
  ship.slots.shift.damaged = true;
  assert(/damaged/.test(why()), 'a damaged drive is reported');
  ship.slots.shift.damaged = false;
  assert(/Not enough Shift Fuel/.test(why()), 'missing Shift Fuel is reported');
  ship.shiftFuel = 8;
  assert(/Undock/.test(why()), 'jumping while docked is refused');
  ship.docked = null;
  ship.course = { waypoints: [], route: [[ship.x + 1, ship.y]] };
  assert(/All stop/.test(why()), 'jumping while flying a course is refused');
  ship.course = null;
  const farSec = gal.sectors.slice().sort((a, b) => Math.hypot(b.x - home.x, b.y - home.y) - Math.hypot(a.x - home.x, a.y - home.y))[0];
  assert(/Unknown destination/.test(jumpInfo(game, farSec.systems[0].id).reason), 'an uncharted system is an unknown destination');
  chartSector(game, farSec.id);
  assert(/Out of range/.test(jumpInfo(game, farSec.systems[0].id).reason), 'a distant system is out of range');
  const info = jumpInfo(game, other.id);
  assert(info.ok && info.cost >= 1, `${other.name} is reachable for ${info.cost} Shift Fuel`);
  const homeSys = JSON.stringify(findSystem(gal, game.systemId)), homeId = game.systemId, fuelBefore = ship.shiftFuel;
  st.ui.view = 'sector'; st.ui.mapSector = home.id; st.ui.secCur = { x: other.gx, y: other.gy };
  handleKey(st, 'return', { name: 'return' });
  assert(st.confirm && /Shift jump/.test(st.confirm.text), 'Enter on a reachable system asks to confirm the jump');
  handleKey(st, 'y', { name: 'y' });
  const there = game.g.system, outer = Math.max(...there.bands.filter((b) => b.group === there.groups[0].id).map((b) => b.ry));
  assert(game.systemId === other.id && ship.shiftFuel === fuelBefore - info.cost && st.ui.view === 'map', 'the jump moves the ship to the new system and uses the stated Shift Fuel');
  assert(there.generated && systemState(game, there) === 'explored' && Math.hypot((ship.x - 60) / 2, ship.y - 30) > outer &&
    game.g.tiles[idx(ship.x, ship.y)] !== T.ASTEROID, 'the ship arrives outside the outermost orbit; the system is generated, stored and explored');
  const tx = ship.x + (ship.x < 60 ? 3 : -3);
  ship.plan = [{ x: tx, y: ship.y }];
  game.ship.course = null;
  engage(game);
  for (let t = 0; t < 30 && ship.course; t += 0.05) update(game, 0.05);
  assert(ship.x === tx && !game.over, 'the ship flies normally in the new system');
  assert(jump(game, homeId) && JSON.stringify(findSystem(gal, homeId)) === homeSys, 'the ship jumps back and the home system is exactly as it was');

  // --- Shift Fuel: buy, harvest raw shift gas then refine, synthesise from exotic gas
  const stnRef = game.g.stations.find((s) => s.refinery);
  Object.assign(ship, { x: stnRef.x, y: stnRef.y, credits: 1000, shiftFuel: 0, materials: {} });
  dock(game, stnRef);
  const cr = ship.credits;
  buyShiftFuel(game);
  assert(ship.shiftFuel === 1 && ship.credits < cr, `Shift Fuel can be bought (${cr - ship.credits}cr a unit)`);
  const giant = game.g.system.bodies.find((b) => b.class === 'Gas Giant' && b.deposits.some((d) => d.resource === 'shift_gas'));
  ship.docked = null; ship.x = giant.x + 2; ship.y = giant.y;
  update(game, 5);
  assert(!ship.materials.shift_gas, 'nothing is harvested from a gas giant you have not surveyed');
  game.knowledge.surveyed.push(giant.id);
  for (let t = 0; t < 12; t += 0.2) update(game, 0.2);
  assert(ship.materials.shift_gas >= 1 && ship.shiftFuel === 1, `the fuel scoop harvests raw shift gas (${ship.materials.shift_gas.toFixed(2)}), which is not yet fuel`);
  Object.assign(ship, { x: stnRef.x, y: stnRef.y });
  dock(game, stnRef);
  refine(game);
  assert(ship.shiftFuel === 2 && ship.materials.shift_gas < 1, 'a station refinery turns raw shift gas into Shift Fuel');
  ship.materials.exotic_gases = 3;
  const cr2 = ship.credits;
  synthesise(game);
  assert(ship.materials.shift_gas >= 1 && ship.materials.exotic_gases === 0 && ship.credits < cr2, `the refinery synthesises shift gas from 3 exotic gas for ${cr2 - ship.credits}cr`);

  const unknownBefore = gal.sectors.filter((s) => sectorState(game, s.id) === 'unknown' && Math.max(Math.abs(s.x - home.x), Math.abs(s.y - home.y)) === 2).length;
  buyCharts(game);
  assert(unknownBefore > 0 && gal.sectors.every((s) => Math.max(Math.abs(s.x - home.x), Math.abs(s.y - home.y)) > 2 || ['charted', 'explored'].includes(sectorState(game, s.id))),
    'sector charts bought at a station chart every sector within 2 of it');

  // --- damage and repair, rescue from a system without stations
  ship.docked = null;
  for (let i = 0; i < 300 && !ship.slots.shift.damaged; i++) { ship.hull = 40; game.universe.time += 0.013; damageViaRock(game); }
  assert(ship.slots.shift.damaged, 'asteroid hits on a battered hull can damage the Shift Drive');
  dock(game, stnRef);
  ship.credits = 2000;
  repair(game);
  assert(!ship.slots.shift.damaged && ship.hull === ship.maxHull, 'a station repair fixes the hull and then the drive');
  const empty = gal.sectors.flatMap((s) => s.systems).find((s) => ensureSystem(gal, s.id).stations.length === 0);
  ship.docked = null;
  enterSystem(game, empty.id);
  Object.assign(ship, { x: 2, y: 2, course: null });
  emergencyTow(game);
  assert(game.systemId !== empty.id && ship.docked && game.g.stations.includes(ship.docked), 'in a system with no station, the beacon tows you to the nearest system that has one');

  // --- ownership changes persist; a new captain inherits the world, not the knowledge
  const target = gal.sectors.find((s) => s.id !== home.id && s.systems.length).systems[0];
  target.owner = gal.factions[1].id; target.state = 'controlled';
  game.universe.folder = null;
  assert(!saveUniverse(tmp, game, Date.UTC(2026, 11, 7)), 'the universe saves');
  const back = loadUniverse(tmp, game.universe.folder);
  const bt = findSystem(back.universe.world.galaxy, target.id);
  assert(bt.owner === gal.factions[1].id && findSystem(back.universe.world.galaxy, other.id).generated, 'ownership changes and generated systems survive save and load without regenerating');
  captainLost(back, 'test');
  const heir = newCaptainGame(back.universe, 'Hal Heir');
  assert(sectorState(heir, farSec.id) !== 'charted' && heir.ship.shiftFuel === 0 && findSystem(heir.universe.world.galaxy, other.id).generated,
    'a new captain inherits the world (generated systems) but not the dead captain\'s charts');

  // --- version-2 universes are removed at start-up
  const dv = path.join(tmp, 'gal-v2');
  fs.mkdirSync(path.join(dv, 'saves', 'part-one'), { recursive: true });
  fs.writeFileSync(path.join(dv, 'saves', 'part-one', 'universe.json'), JSON.stringify({ version: 2, meta: { name: 'Part One' }, universe: { name: 'Part One' }, captain: null }));
  newState({ dataDir: dv, rnd: mulberry32(1), now: () => 0 });
  assert(!listUniverses(dv).length, 'universes from Part 1 (save version 2) are removed at start-up');
}

// One asteroid impact at the ship's position, without moving it.
function damageViaRock(game) {
  const g = game.g, i = idx(game.ship.x, game.ship.y), was = g.tiles[i];
  g.tiles[i] = T.ASTEROID;
  enterCell(game, shipStats(game.ship));
  g.tiles[i] = was;
}

function mkState(tmp, name) {
  return newState({ dataDir: path.join(tmp, 'gal-' + name), rnd: mulberry32(7), now: () => Date.UTC(2026, 11, 7) });
}

module.exports = { selftestGalaxy };
