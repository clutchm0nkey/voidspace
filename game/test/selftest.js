'use strict';
// Headless self-test, run with: node game/starship.js --selftest
const fs = require('fs');
const os = require('os');
const path = require('path');
const { mulberry32, clamp, S } = require('../src/util');
const { mod, shipStats } = require('../src/catalog');
const { MW, MH, T, idx } = require('../src/galaxy');
const { astar } = require('../src/pathing');
const { newGame, captainOf, captainLost, log, addWaypoint, engage, enterCell, update, install } = require('../src/sim');
const { buy } = require('../src/stations');
const { defaultDataDir, loadSettings, serializeUniverse, saveUniverse, readSave, gameFromSave, loadUniverse } = require('../src/saves');
const { CONTROLS, helpLine, controlsLines } = require('../src/controls');
const { newUI } = require('../src/ui');
const { OPTIONS, NAME_MAX, newState, continueTarget, mainItemEnabled, enterGame, doSave, processPending,
  tick } = require('../src/menus');
const { render } = require('../src/render');
const { handleKey } = require('../src/input');
const { selftestSystems } = require('./systemstest');
const { selftestGalaxy } = require('./galaxytest');
const { selftestAnomalies } = require('./anomalytest');
const { selftestEncounters } = require('./encountertest');
const { selftestEncounterKeys } = require('./encountertest2');
const { selftestMaps } = require('./maptest');
const { selftestSaves } = require('./savetest');
const { selftestMarket } = require('./markettest');

// Headless check. Everything that touches disk uses a temp folder.
function selftest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voidspace-selftest-'));
  const snapshot = (dir) => {
    const out = [];
    const walk = (d) => {
      let ents;
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(p + ':' + fs.statSync(p).mtimeMs); }
    };
    walk(dir);
    return out.sort().join('\n');
  };
  const realBefore = snapshot(defaultDataDir());
  let ok = false;
  try {
    selftestNavigation();
    selftestShell(tmp);
    selftestSystems(tmp);
    selftestGalaxy(tmp);
    [selftestAnomalies, selftestMaps, selftestEncounters, selftestEncounterKeys, selftestSaves, selftestMarket].forEach((fn) => fn(tmp));
    assert(snapshot(defaultDataDir()) === realBefore, 'self-test did not touch the real save folder');
    ok = true;
  } catch (e) {
    console.error('FAIL: ' + e.message);
    if (process.env.VS_TRACE) console.error(e.stack);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (!ok) process.exit(1);
  console.log('\nSELFTEST OK');
}

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

// Plot a course to the nearest station, fly it, refit, render both views.
function selftestNavigation() {
  const game = newGame(12345, 'Nav Test', 'Tester'), ship = game.ship;
  const state = { screen: 'game', game, ui: newUI() };
  const target = game.g.stations.filter((s) => s !== game.g.start)
    .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];

  let far = null;
  game.g.tiles.forEach((t, i) => { if (t === T.ORBIT && (!far || Math.hypot(i % MW - ship.x, ((i / MW) | 0) - ship.y) > Math.hypot(far.x - ship.x, far.y - ship.y))) far = { x: i % MW, y: (i / MW) | 0 }; });
  assert(Math.hypot(far.x - ship.x, far.y - ship.y) > shipStats(ship).range && addWaypoint(game, far.x, far.y) !== null, 'basic nav rejects a leg beyond its range');

  ship.cargo.push(mod('nav_tactical', 3));
  install(game, 'nav', ship.cargo.length - 1);
  assert(ship.slots.nav.id === 'nav_tactical' && ship.cargo.some((c) => c.id === 'nav_basic'), 'swap module moves old one to cargo');
  const st = shipStats(ship);
  const pathCells = astar(game.g, ship.x, ship.y, target.x, target.y, st.smart);
  let prev = { x: ship.x, y: ship.y };
  for (let i = 0; i < pathCells.length; i++) {
    const [x, y] = pathCells[i];
    const isLast = i === pathCells.length - 1;
    if (isLast || Math.hypot(pathCells[i + 1][0] - prev.x, pathCells[i + 1][1] - prev.y) > st.range) {
      const err = addWaypoint(game, x, y);
      assert(err === null, `waypoint ${ship.plan.length} at ${x},${y}`);
      prev = { x, y };
    }
  }
  ship.slots.utility = mod('aux_tank', 3);
  ship.fuel = shipStats(ship).fuelCap; // keep the test about navigation, not economy
  engage(game);
  assert(ship.course && ship.docked === null, 'engage lays in a course and undocks');

  state.ui.view = 'map';
  state.ui.cursor = { x: target.x, y: target.y };
  update(game, 0.6);
  const mid = render(state, 100, 30).toPlain();

  let t = 0;
  while (ship.course && t < 600) { update(game, 0.05); t += 0.05; }
  assert(!game.over, 'ship survived the trip (hull ' + ship.hull.toFixed(1) + ')');
  assert(ship.x === target.x && ship.y === target.y, `arrived at ${target.name} after ${t.toFixed(1)}s`);
  assert(ship.docked === target, 'auto-docked on arrival');

  ship.cargo.push(mod('deep_scanner', 3));
  install(game, 'sensors', ship.cargo.length - 1);
  ship.cargo.push(mod('fusion_thruster', 3));
  install(game, 'engine', ship.cargo.length - 1);
  ship.slots.shield = mod('deflector');
  assert(!shipStats(ship).powerOk, 'overloaded loadout is detected');
  ship.slots.shield.on = false;
  ship.slots.sensors.on = false;
  assert(shipStats(ship).powerOk, 'powering modules off fixes the deficit');

  state.ui.view = 'bridge';
  const bridge = render(state, 80, 24).toPlain();
  console.log('\n--- MAP (mid-flight, 100x30) ---\n' + mid);
  console.log('\n--- BRIDGE (80x24) ---\n' + bridge + '\n');
}

// Menus, saves, universes, options and controls, driven through key presses.
function selftestShell(tmp) {
  let clock = Date.UTC(2026, 11, 7, 12, 0, 0);
  const now = () => (clock += 1000);
  const mkState = (dir, seed = 12345) => newState({ dataDir: dir, seed, rnd: mulberry32(99), now });
  const press = (s, name, extra = {}) => {
    const r = handleKey(s, extra.str !== undefined ? extra.str : name, { name, ...extra });
    processPending(s);
    render(s, 80, 24);
    return r;
  };
  const type = (s, text) => { for (const ch of text) press(s, ch === ' ' ? 'space' : ch.toLowerCase(), { str: ch }); };
  const clear = (s) => { for (let i = 0; i < 25; i++) press(s, 'backspace'); };
  const plain = (s) => render(s, 80, 24).toPlain();
  const saveFile = (dir, folder) => path.join(dir, 'saves', folder, 'universe.json');
  const savedAt = (dir, folder) => readSave(dir, folder).meta.savedAt;
  const option = (s, label) => {
    if (!s.ui.options) press(s, 'q');
    while (OPTIONS[s.ui.options.sel] !== label) press(s, 'down');
    return press(s, 'return');
  };
  const findTile = (g, type) => { const i = g.tiles.findIndex((t) => t === type); return { x: i % MW, y: (i / MW) | 0 }; };
  const planets = (g) => [...g.pois.values()].filter((p) => p.type === T.PLANET);
  const screens = [];

  // --- main menu and name entry
  const d1 = path.join(tmp, 'menu');
  const s = mkState(d1);
  assert(s.screen === 'menu' && s.menu.page === 'main' && plain(s).includes('New Universe'), 'launch shows the main menu');
  assert(!mainItemEnabled(s, 0) && s.menu.sel === 1, 'Continue is disabled when there are no saves');
  screens.push(['main menu', plain(s), 'Load Universe']);
  press(s, 'return');
  assert(s.entry && s.entry.steps.length === 3 && s.entry.steps[2].choices, 'New Universe asks for a universe name, a captain name and a galaxy size');
  clear(s); press(s, 'return');
  assert(s.entry && s.entry.step === 0 && s.entry.msg, 'an empty name cannot be accepted');
  type(s, 'X'.repeat(25));
  assert(s.entry.steps[0].value.length === NAME_MAX, `names stop at ${NAME_MAX} characters`);
  press(s, 'escape');
  assert(!s.entry && s.screen === 'menu', 'Esc leaves name entry');
  press(s, 'return'); clear(s); type(s, 'Kazetor Sector'); press(s, 'return');
  screens.push(['name entry', plain(s), 'Captain name']);
  clear(s); type(s, 'Mara Voss'); press(s, 'return');
  assert(plain(s).includes('< Small 5 x 5 >'), 'the galaxy size step starts on Small');
  press(s, 'right');
  assert(plain(s).includes('< Medium 10 x 10 >'), 'Right chooses a bigger galaxy');
  screens.push(['galaxy size', plain(s), 'Galaxy size']);
  press(s, 'left'); press(s, 'return');
  assert(s.screen === 'game' && s.game.universe.world.galaxy.size.w === 5, 'the chosen galaxy size is used');
  assert(s.screen === 'game' && fs.existsSync(saveFile(d1, 'kazetor-sector')), 'New Universe saves to saves/kazetor-sector/ immediately');
  assert(s.game.universe.name === 'Kazetor Sector' && captainOf(s.game).name === 'Mara Voss' && s.game.seed === 12345, 'typed names and --seed are used');
  const dup = newGame(5, 'Kazetor Sector', 'Ike Nor');
  saveUniverse(d1, dup, now());
  assert(dup.universe.folder === 'kazetor-sector-2', 'a duplicate universe name gets its own -2 folder');

  // --- save and load round trip, mid-flight
  const game = s.game, ship = game.ship;
  ship.docked = null;
  ship.docked = game.g.start;
  buy(game, 0);
  const pl = planets(game.g)[0];
  ship.docked = null; ship.x = pl.x; ship.y = pl.y;
  enterCell(game, shipStats(ship));
  const first = game.universe.world.surveyed[pl.id];
  assert(first && first.by === game.captainId && ship.surveys === 1 && ship.surveyValue === pl.body.surveyValue, 'first survey is credited to the captain');
  let wpSet = false;
  for (let dx = 3; dx <= 10 && !wpSet; dx++) for (const sy of [0, 2, -2]) if (!wpSet && addWaypoint(game, pl.x + dx, clamp(pl.y + sy, 0, MH - 1)) === null) wpSet = true;
  for (let dx = -3; dx >= -10 && !wpSet; dx--) if (addWaypoint(game, pl.x + dx, pl.y) === null) wpSet = true;
  assert(wpSet, 'a waypoint near the planet was plotted');
  engage(game);
  update(game, 0.3);
  assert(ship.course, 'ship is mid-flight before saving');
  const before = JSON.stringify(serializeUniverse(game, 'T'));
  assert(saveUniverse(d1, game, now()) === null, 'mid-flight save succeeds');
  const loaded = loadUniverse(d1, 'kazetor-sector');
  assert(JSON.stringify(serializeUniverse(loaded, 'T')) === before,
    'save then load restores ship, cargo, charts, surveys, station stock, course, log and times');
  assert(fs.existsSync(path.join(d1, 'saves', 'kazetor-sector', 'universe.prev.json')), 'the previous save is kept as universe.prev.json');
  let t = 0;
  while ((ship.course || loaded.ship.course) && t < 120) { update(game, 0.05); update(loaded, 0.05); t += 0.05; }
  assert(!ship.course && ship.x === loaded.ship.x && ship.y === loaded.ship.y && Math.abs(ship.fuel - loaded.ship.fuel) < 1e-9,
    `a game loaded mid-flight arrives where the original does (${ship.x},${ship.y})`);

  // --- options menu: pause, controls, autosave toggle, save & quit
  enterGame(s, loadUniverse(d1, 'kazetor-sector'));
  const g2 = s.game;
  g2.ship.course = null;
  g2.ship.x = g2.g.start.x; g2.ship.y = g2.g.start.y; g2.ship.docked = g2.g.start;
  press(s, 'q');
  assert(s.ui.options, 'Q opens the options menu');
  screens.push(['options menu', plain(s), 'Save & quit to desktop']);
  const tBefore = g2.time;
  tick(s, 1);
  assert(g2.time === tBefore, 'the game is paused while the options menu is open');
  press(s, 'escape');
  assert(!s.ui.options, 'Esc resumes');
  tick(s, 0.1);
  assert(g2.time > tBefore, 'the game runs again after resuming');
  press(s, 'escape');
  assert(s.ui.options, 'Esc on the bridge opens the options menu');
  press(s, 'escape');
  press(s, 'm'); press(s, 'q');
  assert(s.ui.options && s.ui.view === 'map', 'Q opens the options menu from the nav map');
  press(s, 'escape'); press(s, 'escape');
  assert(!s.ui.options && s.ui.view === 'bridge', 'Esc on the map still goes back to the bridge');

  option(s, 'Controls');
  assert(s.controls && plain(s).includes('CONTROLS'), 'Controls opens from the options menu');
  screens.push(['controls', plain(s), 'BRIDGE']);
  press(s, 'escape');
  assert(!s.controls && s.ui.options && s.screen === 'game', 'Esc on Controls returns to the options menu');
  press(s, 'escape');

  // autosave on dock
  saveUniverse(d1, g2, now());
  let at = savedAt(d1, 'kazetor-sector');
  press(s, 'd'); press(s, 'd');
  assert(g2.ship.docked && savedAt(d1, 'kazetor-sector') !== at, 'autosave ON: docking saves the game');
  option(s, 'Autosave on dock');
  assert(s.settings.autosaveOnDock === false && loadSettings(d1).autosaveOnDock === false, 'autosave toggled OFF and stored in settings.json');
  press(s, 'escape');
  at = savedAt(d1, 'kazetor-sector');
  press(s, 'd'); press(s, 'd');
  assert(g2.ship.docked && savedAt(d1, 'kazetor-sector') === at, 'autosave OFF: docking does not save');
  assert(mkState(d1).settings.autosaveOnDock === false, 'the autosave setting survives a restart');
  option(s, 'Autosave on dock');
  press(s, 'escape');

  // save game / quit without saving / save & quit
  option(s, 'Save game');
  assert(savedAt(d1, 'kazetor-sector') !== at, 'Save game saves');
  press(s, 'escape');
  const keptCredits = g2.ship.credits;
  g2.ship.credits = 99999;
  option(s, 'Quit without saving');
  assert(s.confirm, 'Quit without saving asks first');
  screens.push(['confirm', plain(s), 'Y: yes']);
  assert(press(s, 'n') === undefined && !s.confirm && s.ui.options, 'N cancels quitting');
  option(s, 'Quit without saving');
  assert(press(s, 'y') === 'quit' && readSave(d1, 'kazetor-sector').meta.captain.credits === keptCredits,
    'Y quits and the last save is unchanged');
  press(s, 'escape'); // close options left open behind the confirm
  assert(option(s, 'Save & quit to desktop') === 'quit' && readSave(d1, 'kazetor-sector').meta.captain.credits === 99999,
    'Save & quit to desktop saves and quits');
  press(s, 'escape');
  option(s, 'Save & quit to main menu');
  assert(s.screen === 'menu' && s.menu.page === 'main', 'Save & quit to main menu shows the main menu');
  assert(mainItemEnabled(s, 0) && s.menu.sel === 0, 'Continue is offered once a living captain is saved');
  press(s, 'down'); press(s, 'down'); press(s, 'down');
  press(s, 'return');
  assert(s.controls && s.screen === 'menu', 'Controls opens from the main menu');
  for (let i = 0; i < 100; i++) press(s, 'down');
  assert(plain(s).includes('CONTROLS SCREEN') && !plain(s).includes('  BRIDGE'), 'the controls screen scrolls to its last group');
  press(s, 'up');
  assert(s.controls.scroll === controlsLines().length - 21, 'scrolling back up responds at once');
  press(s, 'escape');
  assert(!s.controls && s.screen === 'menu' && s.menu.page === 'main', 'Esc on Controls returns to the main menu');

  // --- death, the registry, and a new captain in the same universe
  const d2 = path.join(tmp, 'death');
  const sd = mkState(d2);
  enterGame(sd, newGame(12345, 'Belmon Reach', 'Rex Doom'));
  doSave(sd, null);
  sd.settings.autosaveOnDock = false;
  const dg = sd.game, rex = captainOf(dg), dpl = planets(dg.g)[1];
  rex.record.wanted = 3; // stands in for future facts such as wanted level
  dg.ship.docked = null; dg.ship.x = dpl.x; dg.ship.y = dpl.y;
  enterCell(dg, shipStats(dg.ship));
  const rock = findTile(dg.g, T.ASTEROID);
  dg.ship.x = rock.x; dg.ship.y = rock.y; dg.ship.hull = 1;
  enterCell(dg, shipStats(dg.ship));
  processPending(sd);
  assert(dg.over && rex.status === 'dead' && rex.death.cause === 'asteroid impact' && rex.death.near && rex.death.x === rock.x,
    `captain marked dead with cause and place (near ${rex.death.near})`);
  const wreck = dg.universe.world.wrecks[0];
  assert(wreck && wreck.systemId === dg.systemId && wreck.x === rock.x && wreck.y === rock.y && wreck.shipName === rex.shipName && wreck.modules.length > 0, 'a wreck is stored where the ship died');
  assert(dg.universe.world.history.some((h) => h.type === 'lost' && h.captainId === rex.id), 'the loss is written into history');
  const deadSave = readSave(d2, 'belmon-reach');
  assert(deadSave.meta.captain === null && deadSave.meta.lost === 1, 'death is saved immediately, even with autosave off');
  assert(gameFromSave(deadSave, 'belmon-reach') === null, 'a dead captain can never be loaded');
  screens.push(['game over', plain(sd), 'SHIP DESTROYED']);
  press(sd, 'return');
  assert(sd.entry && sd.entry.steps.length === 1, 'Enter on game over asks for a new captain');
  clear(sd); type(sd, 'Ada Nova'); press(sd, 'return');
  const ng = sd.game, ada = captainOf(ng);
  assert(ada.name === 'Ada Nova' && ng.ship.docked === ng.g.start && ng.ship.credits === 400 && !ng.over, 'the new captain starts fresh at the start station');
  const knownCount = (g) => g.known.reduce((a, b) => a + b, 0);
  assert(knownCount(ng.g) === knownCount(newGame(12345).g) && knownCount(ng.g) < knownCount(dg.g),
    'the new captain does not inherit the dead captain\'s charts');
  const npl = ng.g.pois.get(idx(dpl.x, dpl.y));
  ng.ship.docked = null; ng.ship.x = npl.x; ng.ship.y = npl.y;
  enterCell(ng, shipStats(ng.ship));
  assert(ng.universe.world.surveyed[npl.id].by === rex.id && ng.ship.surveys === 0 && ng.knowledge.surveyed.includes(npl.id), 'a planet surveyed by the dead captain stays surveyed and pays nothing');
  doSave(sd, null);
  const reloaded = loadUniverse(d2, 'belmon-reach');
  const regs = reloaded.universe.registry;
  assert(regs.length === 2 && regs[0].status === 'dead' && regs[0].record.wanted === 3 && regs[1].name === 'Ada Nova',
    'the registry keeps both captains, and the dead captain\'s record survives');
  assert(reloaded.universe.world.wrecks.length === 1, 'the wreck is still part of the universe');

  // --- Continue picks the newest universe with a living captain
  const d3 = path.join(tmp, 'continue');
  const a = newGame(1, 'Alpha Sector', 'Ann'); saveUniverse(d3, a, now());
  const b = newGame(2, 'Beta Sector', 'Bo'); saveUniverse(d3, b, now());
  const c = newGame(3, 'Gamma Sector', 'Cy'); captainLost(c, 'test'); saveUniverse(d3, c, now());
  const sc = mkState(d3);
  assert(continueTarget(sc).folder === 'beta-sector', 'Continue skips the newer universe that has no living captain');
  press(sc, 'return');
  assert(sc.screen === 'game' && captainOf(sc.game).name === 'Bo', 'Continue loads the most recent living captain');
  option(sc, 'Save & quit to main menu');
  press(sc, 'down'); press(sc, 'down'); press(sc, 'return'); // Load Universe
  assert(sc.menu.page === 'list' && sc.menu.universes[0].folder === 'beta-sector', 'Load Universe lists newest first');
  while (sc.menu.universes[sc.menu.listSel].folder !== 'gamma-sector') press(sc, 'down');
  press(sc, 'return');
  assert(sc.entry && sc.entry.intro.includes('no living captain'), 'loading a universe with no living captain asks for a new one');
  press(sc, 'escape');

  // --- unreadable saves and deleting
  fs.mkdirSync(path.join(d3, 'saves', 'broken'), { recursive: true });
  fs.writeFileSync(path.join(d3, 'saves', 'broken', 'universe.json'), 'this is not json');
  const sx = mkState(d3);
  press(sx, 'down'); press(sx, 'down'); press(sx, 'return');
  assert(sx.menu.universes.some((u) => u.folder === 'broken' && u.error) && plain(sx).includes('unreadable'), 'a corrupt save shows as unreadable');
  while (sx.menu.universes[sx.menu.listSel].folder !== 'broken') press(sx, 'down');
  press(sx, 'return');
  assert(sx.screen === 'menu' && sx.menu.msg && sx.menu.msg.style === S.bred, 'opening a corrupt save shows an error, no crash');
  press(sx, 'd'); press(sx, 'n');
  assert(fs.existsSync(path.join(d3, 'saves', 'broken')), 'N keeps the universe');
  press(sx, 'd'); press(sx, 'y');
  assert(!fs.existsSync(path.join(d3, 'saves', 'broken')), 'Y deletes the corrupt universe');
  while (sx.menu.universes[sx.menu.listSel].folder !== 'alpha-sector') press(sx, 'up');
  press(sx, 'd'); press(sx, 'y');
  assert(!fs.existsSync(path.join(d3, 'saves', 'alpha-sector')) && sx.menu.universes.length === 2, 'Y deletes a universe folder');

  // --- a long list scrolls
  const d4 = path.join(tmp, 'list30');
  for (let i = 0; i < 30; i++) saveUniverse(d4, newGame(1000 + i, `Test Universe ${i}`, 'Tester'), now());
  const sl = mkState(d4);
  press(sl, 'down'); press(sl, 'down'); press(sl, 'return');
  assert(sl.menu.universes.length === 30 && sl.menu.universes[0].meta.name === 'Test Universe 29', 'all 30 universes are listed, newest first');
  screens.push(['universe list', plain(sl), 'Test Universe 29']);
  for (let i = 0; i < 29; i++) press(sl, 'down');
  assert(plain(sl).includes('Test Universe 0 ') && !plain(sl).includes('Test Universe 29'), 'the list scrolls to its last entry');

  // --- every key the game reacts to is in CONTROLS
  const KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').concat(['up', 'down', 'left', 'right', 'return', 'escape', 'backspace', 'tab', 'space', '.', 'home']);
  const contexts = {
    bridge: [['Bridge', 'Docked', 'Any game view'], (k) => { k.game.ship.docked = null; }],
    docked: [['Bridge', 'Docked', 'Any game view'], () => {}],
    map: [['System map', 'Any game view'], (k) => { k.ui.view = 'map'; k.ui.cursor = { x: k.game.ship.x + 2, y: k.game.ship.y }; }],
    system: [['System listing', 'Any game view'], (k) => { k.ui.view = 'system'; }],
    sector: [['Sector map', 'Any game view'], (k) => { k.ui.view = 'sector'; k.ui.mapSector = k.game.systemId.split('.')[0]; }],
    galaxy: [['Galaxy map', 'Any game view'], (k) => { k.ui.view = 'galaxy'; }],
    list: [['Market and refit lists', 'Any game view'], (k) => { k.ui.mode = 'shop'; }],
  };
  const undocumented = [];
  const dk = path.join(tmp, 'keys');
  for (const [ctx, [groups, setup]] of Object.entries(contexts)) {
    for (const k of KEYS) {
      const ks = mkState(dk);
      enterGame(ks, newGame(4242, 'Key Sector', 'Kit'));
      setup(ks);
      const snap = () => JSON.stringify({ ui: { ...ks.ui, routes: 0, routeKey: 0 }, ship: { ...ks.game.ship, docked: ks.game.ship.docked && ks.game.ship.docked.name },
        log: ks.game.log.length, confirm: !!ks.confirm, controls: !!ks.controls, screen: ks.screen });
      const s0 = snap();
      handleKey(ks, k, { name: k });
      if (snap() !== s0 && !CONTROLS.some((cn) => groups.includes(cn.group) && cn.ids && cn.ids.includes(k))) undocumented.push(`${ctx}:${k}`);
    }
  }
  assert(!undocumented.length, 'every key the game reacts to is listed in CONTROLS' + (undocumented.length ? ': ' + undocumented.join(' ') : ''));

  // --- screens fit 80x24 and help lines are not cut off
  for (const [label, text, must] of screens) {
    assert(text.includes(must) && text.split('\n').length === 24 && text.split('\n').every((l) => l.length <= 80), `${label} renders at 80x24`);
  }
  const long = ['bridge', 'docked', 'map', 'system', 'sector', 'galaxy', 'list', 'options', 'over', 'menu', 'universes', 'entry', 'controls', 'encounter', 'encounterdone'].filter((cx) => helpLine(cx).length > 78);
  assert(!long.length, 'every help line fits in 80 columns' + (long.length ? ': ' + long.join(' ') : ''));
}

module.exports = { selftest };
