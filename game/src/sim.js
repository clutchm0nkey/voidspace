'use strict';
// Rules and simulation: universes, captains, knowledge, flight, hazards, surveys, harvesting.
// Station services live in stations.js, Shift jumps in travel.js.
// Never touches the disk: asks the app to save through game.pending.
const { mulberry32, SQ2, S } = require('./util');
const { SLOTS, SLOT_LABEL, MATERIALS_HOLD, CATALOG, mod, shipStats } = require('./catalog');
const { T, inb, idx, randomName, SHIP_PREFIX, nearStar } = require('./galaxy');
const { genWorld, ensureSystem, findSector, buildGrid, baseCharts } = require('./world');
const { astar, planRoute, routeEstimate } = require('./pathing');
const { wreckAnomaly, detectAnomalies } = require('./anomalygen');

// A universe is a generated world (galaxy -> sectors -> systems) plus everything that has
// happened in it. It outlives its captains. Stations in game.g are the stored world objects,
// so their stock changes the world directly; first surveys are recorded in world.surveyed.
function newUniverse(seed, name, size) {
  return { name, folder: null, seed, time: 0, nextCaptainId: 1, registry: [],
    world: { galaxy: genWorld(seed, size), surveyed: {}, wrecks: [], history: [] } };
}

// Captain knowledge (spec 9.1). Sectors: detected -> charted -> explored. Systems: detected
// (position and name) -> explored (visited, with charts); 'surveyed' = every body surveyed.
const STATE_RANK = { unknown: 0, detected: 1, charted: 2, explored: 3 };
const sectorState = (game, id) => game.knowledge.sectors[id] || 'unknown';
function raiseSector(game, id, state) {
  if (STATE_RANK[state] > STATE_RANK[sectorState(game, id)]) game.knowledge.sectors[id] = state;
}
// Charting a sector reveals its systems' positions, names and owners.
function chartSector(game, id) {
  raiseSector(game, id, 'charted');
  for (const sys of findSector(game.universe.world.galaxy, id).systems) if (!game.knowledge.systems[sys.id]) game.knowledge.systems[sys.id] = { state: 'detected' };
}
// Being in a sector explores it and detects the sectors around it.
function exploreSector(game, id) {
  const gal = game.universe.world.galaxy, sec = findSector(gal, id);
  chartSector(game, id);
  raiseSector(game, id, 'explored');
  for (const s of gal.sectors) if (Math.max(Math.abs(s.x - sec.x), Math.abs(s.y - sec.y)) === 1) raiseSector(game, s.id, 'detected');
}
function systemState(game, sys) {
  const k = game.knowledge.systems[sys.id];
  if (!k) return 'unknown';
  if (k.state === 'explored' && sys.generated && sys.bodies.every((b) => game.knowledge.surveyed.includes(b.id))) return 'surveyed';
  return k.state;
}

// The flight grid of one system (generated now if nobody has been there), with this
// captain's charts of it (stars, stations and orbits are charted on the first visit).
function enterSystem(game, systemId) {
  const sys = ensureSystem(game.universe.world.galaxy, systemId, game.universe.world.wrecks); // wrecks: Part 2 saves convert on load
  const g = buildGrid(sys);
  exploreSector(game, systemId.split('.')[0]);
  const k = game.knowledge.systems[systemId];
  if (!k.charts) Object.assign(k, { state: 'explored', charts: baseCharts(g), orbits: true });
  g.known = k.charts;
  game.systemId = systemId;
  game.g = g;
  detectIn(game, (sys.anomalies || []).filter((a) => a.category === 'distress'));
  return g;
}

// What a captain knows about a body: 'unknown' (never seen), 'detected' (seen on the charts),
// 'surveyed' (flown onto it: full details and deposits). A belt is detected once any rock is seen.
function bodyKnowledge(game, body) {
  if (game.knowledge.surveyed.includes(body.id)) return 'surveyed';
  const g = game.g;
  if (body.kind === 'belt') {
    const k = g.system.bodies.filter((b) => b.kind === 'belt').indexOf(body);
    for (let i = 0; i < g.beltOf.length; i++) if (g.beltOf[i] === k && g.known[i]) return 'detected';
    return 'unknown';
  }
  return g.known[idx(body.x, body.y)] ? 'detected' : 'unknown';
}

function history(universe, type, text, captainId = null) {
  universe.world.history.push({ time: Math.round(universe.time * 10) / 10, type, text, captainId });
}

// A fresh captain and ship at the universe's start station, with blank charts.
function newCaptainGame(universe, captainName) {
  const id = universe.nextCaptainId++;
  const nameRnd = mulberry32((universe.seed + id * 7919) >>> 0);
  const shipName = `${SHIP_PREFIX[Math.floor(nameRnd() * SHIP_PREFIX.length)]} ${randomName(nameRnd)}`;
  universe.registry.push({ id, name: captainName, shipName, startedAt: universe.time, endedAt: null, status: 'active',
    death: null, final: null, record: {} });
  const game = { seed: universe.seed, universe, captainId: id, systemId: null, g: null, ship: null, log: [], time: 0,
    over: false, flags: {}, pending: {}, knowledge: { sectors: {}, systems: {}, surveyed: [], anomalies: {} } };
  const g = enterSystem(game, universe.world.galaxy.start.systemId);
  const ship = {
    x: g.start.x, y: g.start.y, hull: 100, maxHull: 100, fuel: 70, credits: 400, surveys: 0, surveyValue: 0,
    shiftFuel: 0, materials: {}, // Shift Fuel tank; raw materials hold (shift gas, exotic gas)
    slots: { engine: mod('ion_drive'), reactor: mod('fission'), nav: mod('nav_basic'), sensors: mod('sensor_array'), shield: null, utility: mod('fuel_scoop'), shift: null },
    cargo: [mod('fusion_thruster'), mod('deflector')],
    plan: [],        // waypoints being plotted on the map
    course: null,    // { waypoints, route } the ship is flying
    progress: 0,
    docked: g.start,
  };
  game.ship = ship;
  reveal(game);
  history(universe, 'command', `Capt. ${captainName} takes command of the ${shipName} at ${g.start.name}.`, id);
  log(game, `Welcome aboard the ${shipName}, Capt. ${captainName}. Docked at ${g.start.name}.`, S.bcyan);
  log(game, 'Press M to open the nav map, plot waypoints with ENTER, then E to engage.', S.white);
  return game;
}

function newGame(seed, universeName = 'Unnamed Sector', captainName = 'Captain', size) {
  return newCaptainGame(newUniverse(seed, universeName, size), captainName);
}

const captainOf = (game) => game.universe.registry.find((c) => c.id === game.captainId);

function nearestPlace(g, x, y) {
  const places = g.stars.concat(g.stations);
  return places.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
}

// Death is final: record it in the registry, leave a wreck, write history, and ask for a save.
function captainLost(game, cause) {
  const { ship, universe } = game, cap = captainOf(game);
  const near = nearestPlace(game.g, ship.x, ship.y).name;
  game.over = true;
  ship.course = null;
  Object.assign(cap, { status: 'dead', endedAt: universe.time, death: { cause, x: ship.x, y: ship.y, near },
    final: { credits: ship.credits, surveys: ship.surveys } });
  const wreck = { systemId: game.systemId, x: ship.x, y: ship.y, captainId: cap.id, captainName: cap.name, shipName: cap.shipName,
    time: universe.time, modules: SLOTS.map((s) => ship.slots[s]).filter(Boolean).map((m) => ({ ...m })),
    cargo: ship.cargo.map((m) => ({ ...m })), credits: ship.credits, salvaged: false };
  universe.world.wrecks.push(wreck);
  const sys = game.g.system, wa = wreckAnomaly(sys, wreck, sys.anomalies.length + 1);
  wreck.anomalyId = wa.id;
  sys.anomalies.push(wa);
  history(universe, 'lost', `The ${cap.shipName} was destroyed near ${near} (${cause}). Capt. ${cap.name} was lost.`, cap.id);
  game.pending.deathSave = true;
  log(game, 'Hull breach. The ship is lost.', S.bred);
}

function log(game, msg, style = S.white) {
  game.log.push({ msg, style });
  if (game.log.length > 50) game.log.shift();
}

function reveal(game) {
  const { g, ship } = game, st = shipStats(ship);
  const inNebula = g.tiles[idx(ship.x, ship.y)] === T.NEBULA;
  const r = inNebula && !st.nebulaSight ? 1 : st.radius;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r + 1) continue;
    const x = ship.x + dx, y = ship.y + dy;
    if (inb(x, y)) g.known[idx(x, y)] = 1;
  }
  detectIn(game, detectAnomalies(g.system, ship.x, ship.y, r, game.knowledge.anomalies));
}

// Sensors: newly detected anomalies enter this captain's knowledge, with a log line each.
// saves.js defaults knowledge.anomalies to {} on load, so the guard below only covers direct
// construction; a loaded Part 2 captain detects its system's distress beacons on load.
function detectIn(game, list) {
  const known = game.knowledge.anomalies;
  if (!known) return;
  for (const a of list) {
    if (known[a.id]) continue;
    known[a.id] = 'detected';
    const body = a.nearId ? game.g.bodies.get(a.nearId) : null;
    log(game, body ? `Sensors: anomaly detected near ${body.designation} - ${a.name}.` : `Sensors: anomaly detected in open space - ${a.name}.`, S.bcyan);
  }
}

function poiAt(game, x, y) { return game.g.pois.get(idx(x, y)); }

function addWaypoint(game, x, y) {
  const { g, ship } = game, st = shipStats(ship);
  if (!inb(x, y)) return 'Outside charted space.';
  if (g.tiles[idx(x, y)] === T.STAR) return 'Cannot plot a waypoint inside a star.';
  if (ship.plan.length >= st.waypoints) return `Nav computer holds ${st.waypoints} waypoint(s). Upgrade NAV for more.`;
  const prev = ship.plan.length ? ship.plan[ship.plan.length - 1] : { x: ship.x, y: ship.y };
  if (prev.x === x && prev.y === y) return 'Already there.';
  const d = Math.hypot(x - prev.x, y - prev.y);
  if (d > st.range) return `Leg of ${d.toFixed(1)} exceeds nav range ${st.range}. Add a closer waypoint.`;
  if (!astar(g, prev.x, prev.y, x, y, st.smart)) return 'No route to that point.';
  ship.plan.push({ x, y });
  return null;
}

function engage(game) {
  const { ship } = game, st = shipStats(ship);
  if (!ship.plan.length) return log(game, 'No course plotted. Open the map (M) and add waypoints.', S.byellow);
  if (!ship.slots.engine) return log(game, 'No engine installed.', S.bred);
  if (!ship.slots.engine.on) return log(game, 'Engine is powered off (P on the bridge).', S.bred);
  if (!st.powerOk) return log(game, `Power deficit ${st.powerUse}/${st.powerOut}. Shut something down first.`, S.bred);
  if (ship.fuel <= 0.01) return log(game, 'Tanks are dry.', S.bred);
  const route = planRoute(game, ship, ship.plan);
  if (!route) return log(game, 'Nav computer could not resolve the route.', S.bred);
  const est = routeEstimate(game, ship, route);
  if (ship.docked) log(game, `Undocking from ${ship.docked.name}.`, S.gray);
  ship.docked = null;
  ship.course = { waypoints: ship.plan.slice(), route };
  ship.plan = [];
  ship.progress = 0;
  log(game, `Course laid in: ${est.cells} cells, ETA ${est.time.toFixed(1)}s, ~${est.fuel.toFixed(0)} fuel.`, S.bgreen);
  if (est.fuel > ship.fuel) log(game, 'Warning: not enough fuel to finish this course.', S.byellow);
}

function allStop(game) {
  if (!game.ship.course) return;
  game.ship.course = null;
  game.ship.progress = 0;
  log(game, 'All stop. Holding position.', S.byellow);
}

function dock(game, stn) {
  const ship = game.ship;
  ship.docked = stn;
  game.pending.dockSave = true; // the app autosaves if the player enabled it
  log(game, `Docked at ${stn.name}.`, S.bmagenta);
  if (ship.surveys) {
    const pay = ship.surveyValue;
    ship.credits += pay;
    log(game, `Sold ${ship.surveys} survey(s) for ${pay}cr.`, S.bgreen);
    ship.surveys = 0;
    ship.surveyValue = 0;
  }
}

function enterCell(game, st) {
  const { g, ship } = game;
  reveal(game);
  const t = g.tiles[idx(ship.x, ship.y)];
  if (t === T.ASTEROID) {
    const dmg = 6 * (1 - st.absorb);
    ship.hull = Math.max(0, ship.hull - dmg);
    if (game.time - (game.flags.rockLog || -9) > 1.5) {
      log(game, `Asteroid impacts! Hull -${dmg.toFixed(1)} per cell.`, S.bred);
      game.flags.rockLog = game.time;
    }
    if (ship.hull <= 0) return captainLost(game, 'asteroid impact');
    damageDrive(game);
    const belt = g.system.bodies.filter((b) => b.kind === 'belt')[g.beltOf[idx(ship.x, ship.y)]];
    if (belt) survey(game, belt);
  }
  const p = poiAt(game, ship.x, ship.y);
  if (p && p.body) survey(game, p.body);
  const c = ship.course;
  if (c && c.waypoints.length && c.waypoints[0].x === ship.x && c.waypoints[0].y === ship.y) {
    c.waypoints.shift();
    if (c.waypoints.length) log(game, `Waypoint reached. ${c.waypoints.length} to go.`, S.green);
  }
}

// Flying onto a planet or moon surveys it for this captain. Only the first survey in the
// universe has data worth selling; its value depends on the body.
function survey(game, body) {
  const { ship, universe } = game, k = game.knowledge;
  if (k.surveyed.includes(body.id)) return;
  k.surveyed.push(body.id);
  const first = universe.world.surveyed[body.id];
  if (!first) {
    universe.world.surveyed[body.id] = { by: game.captainId, time: Math.round(universe.time * 10) / 10 };
    ship.surveys++;
    ship.surveyValue += body.surveyValue;
    history(universe, 'survey', `Capt. ${captainOf(game).name} made the first survey of ${body.designation}.`, game.captainId);
    log(game, `Surveyed ${body.designation} (${body.class}). Data worth ${body.surveyValue}cr at any station.`, S.bgreen);
  } else {
    const by = universe.registry.find((c) => c.id === first.by);
    log(game, `Surveyed ${body.designation}. First survey was Capt. ${by ? by.name : 'unknown'}'s: no data to sell.`, S.gray);
  }
}

// Hard knocks can damage the Shift Drive: 10% a hit while the hull is below half.
function damageDrive(game) {
  const { ship, universe } = game, d = ship.slots.shift;
  if (!d || d.damaged || ship.hull >= ship.maxHull / 2) return;
  if (mulberry32((universe.seed ^ Math.floor(universe.time * 1000) ^ (ship.x * 131 + ship.y)) >>> 0)() < 0.1) {
    d.damaged = true;
    log(game, 'Shift Drive damaged! Repair the hull at a station to fix it.', S.bred);
  }
}

// Fuel scoop near a gas giant this captain has surveyed: raw shift gas (or exotic gas)
// collects in the materials hold. Only a refinery turns it into Shift Fuel.
function harvest(game, st, dt) {
  const { g, ship } = game;
  const giant = st.scoop > 0 && g.system.bodies.find((b) => b.class === 'Gas Giant' && Math.max(Math.abs(b.x - ship.x), Math.abs(b.y - ship.y)) <= 2 &&
    game.knowledge.surveyed.includes(b.id) && b.deposits.some((d) => d.resource === 'shift_gas' || d.resource === 'exotic_gases'));
  const held = Object.values(ship.materials).reduce((a, b) => a + b, 0);
  if (!giant || held >= MATERIALS_HOLD) { game.flags.harvesting = null; return; }
  const what = giant.deposits.some((d) => d.resource === 'shift_gas') ? 'shift_gas' : 'exotic_gases';
  ship.materials[what] = Math.min((ship.materials[what] || 0) + 0.1 * (st.scoop / 1.5) * dt, (ship.materials[what] || 0) + MATERIALS_HOLD - held);
  if (game.flags.harvesting !== giant.id) log(game, `Harvesting raw ${what === 'shift_gas' ? 'shift gas' : 'exotic gas'} from ${giant.designation}.`, S.byellow);
  game.flags.harvesting = giant.id;
}

// Smart nav only: when sensors reveal rocks on the road ahead, re-plot the remaining legs.
function rerouteIfHazard(game) {
  const { g, ship } = game, c = ship.course;
  const rocks = (route) => route.slice(0, 15).filter(([x, y]) => g.known[idx(x, y)] && g.tiles[idx(x, y)] === T.ASTEROID).length;
  const before = rocks(c.route);
  if (!before) return;
  const r = planRoute(game, ship, c.waypoints);
  if (r && rocks(r) < before) {
    c.route = r;
    if (game.time - (game.flags.rerouteLog || -9) > 2) log(game, 'Nav: asteroids detected ahead, re-routing.', S.bcyan);
    game.flags.rerouteLog = game.time;
  }
}

function update(game, dt) {
  if (game.over || game.encounter) return;
  game.time += dt;
  game.universe.time += dt;
  const { g, ship } = game, st = shipStats(ship);

  if (st.scoop > 0 && nearStar(g, ship.x, ship.y, 2) && ship.fuel < st.fuelCap) {
    ship.fuel = Math.min(st.fuelCap, ship.fuel + st.scoop * dt);
    if (!game.flags.scooping) log(game, 'Fuel scoop engaged: skimming stellar plasma.', S.byellow);
    game.flags.scooping = true;
  } else game.flags.scooping = false;
  if (ship.fuel > st.fuelCap) ship.fuel = st.fuelCap;
  harvest(game, st, dt);

  const c = ship.course;
  if (!c) return;
  if (!st.powerOk) {
    if (!game.flags.pwrWarn) log(game, 'POWER DEFICIT: engines stalled. Reduce load or upgrade the reactor.', S.bred);
    game.flags.pwrWarn = true;
    return;
  }
  game.flags.pwrWarn = false;
  if (st.speed <= 0) { ship.course = null; return log(game, 'Engine offline. Course aborted.', S.bred); }

  const neb = g.tiles[idx(ship.x, ship.y)] === T.NEBULA;
  ship.progress += st.speed * (neb ? 0.6 : 1) * dt;
  while (c.route.length && !game.over) {
    const [nx, ny] = c.route[0];
    const d = nx !== ship.x && ny !== ship.y ? SQ2 : 1;
    if (ship.progress < d) break;
    const cost = d * st.fuelPerCell;
    if (ship.fuel < cost) {
      ship.fuel = 0;
      ship.course = null;
      log(game, 'Fuel exhausted! Adrift. Press B for an emergency tow.', S.bred);
      return;
    }
    ship.fuel -= cost;
    ship.progress -= d;
    ship.x = nx; ship.y = ny;
    c.route.shift();
    enterCell(game, st);
    if (st.smart && ship.course) rerouteIfHazard(game);
  }
  if (ship.course && !c.route.length) {
    ship.course = null;
    ship.progress = 0;
    const p = poiAt(game, ship.x, ship.y);
    log(game, `Arrived${p && g.known[idx(ship.x, ship.y)] ? ' at ' + p.name : ''} (${ship.x},${ship.y}).`, S.bcyan);
    if (p && p.type === T.STATION) dock(game, p);
  }
}

// Swap a cargo module into a slot (or pass null to unequip).
function install(game, slot, cargoIdx) {
  const { ship } = game;
  if (ship.course) return log(game, 'Cannot refit modules in flight. All stop (X) first.', S.byellow);
  const old = ship.slots[slot];
  if (cargoIdx === null) {
    if (slot === 'reactor') return log(game, 'The ship needs a reactor.', S.bred);
    ship.slots[slot] = null;
    ship.cargo.push(old);
    return log(game, `${CATALOG[old.id].name} moved to cargo.`, S.white);
  }
  const m = ship.cargo.splice(cargoIdx, 1)[0];
  ship.slots[slot] = m;
  if (old) ship.cargo.push(old);
  const st = shipStats(ship);
  ship.fuel = Math.min(ship.fuel, st.fuelCap);
  log(game, `Installed ${CATALOG[m.id].name} Mk${m.level} in ${SLOT_LABEL[slot]}.`, S.bgreen);
  if (!st.powerOk) log(game, `Power now ${st.powerUse}/${st.powerOut}: overloaded!`, S.bred);
}

module.exports = { enterSystem, bodyKnowledge, survey, sectorState, systemState, chartSector, newCaptainGame, newGame, captainOf,
  nearestPlace, captainLost, log, history, reveal, poiAt, addWaypoint, engage, allStop, dock, enterCell, update, install };
