'use strict';
// Rules and simulation: universes, captains, flight, hazards, surveys, station services.
// Never touches the disk: asks the app to save through game.pending.
const { mulberry32, SQ2, S } = require('./util');
const { SLOTS, SLOT_LABEL, MAX_LEVEL, CATALOG, mod, upgradeCost, buyPrice, shipStats } = require('./catalog');
const { T, inb, idx, randomName, SHIP_PREFIX, nearStar } = require('./galaxy');
const { genWorld, findSystem, buildGrid, baseCharts } = require('./world');
const { astar, planRoute, routeEstimate } = require('./pathing');

// A universe is a generated world (galaxy -> sectors -> systems) plus everything that has
// happened in it. It outlives its captains. Stations in game.g are the stored world objects,
// so their stock changes the world directly; first surveys are recorded in world.surveyed.
function newUniverse(seed, name) {
  return { name, folder: null, seed, time: 0, nextCaptainId: 1, registry: [],
    world: { galaxy: genWorld(seed), surveyed: {}, wrecks: [], history: [] } };
}

// The flight grid of one system, with this captain's charts of it (charted on first visit).
function enterSystem(game, systemId) {
  const sys = findSystem(game.universe.world.galaxy, systemId);
  const g = buildGrid(sys);
  const k = game.knowledge.systems[systemId] || (game.knowledge.systems[systemId] = { charts: baseCharts(g), orbits: true });
  g.known = k.charts;
  game.systemId = systemId;
  game.g = g;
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
    over: false, flags: {}, pending: {}, knowledge: { systems: {}, surveyed: [] } };
  const g = enterSystem(game, universe.world.galaxy.start.systemId);
  const ship = {
    x: g.start.x, y: g.start.y, hull: 100, maxHull: 100, fuel: 70, credits: 400, surveys: 0, surveyValue: 0,
    slots: { engine: mod('ion_drive'), reactor: mod('fission'), nav: mod('nav_basic'), sensors: mod('sensor_array'), shield: null, utility: mod('fuel_scoop') },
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

function newGame(seed, universeName = 'Unnamed Sector', captainName = 'Captain') {
  return newCaptainGame(newUniverse(seed, universeName), captainName);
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
  universe.world.wrecks.push({ systemId: game.systemId, x: ship.x, y: ship.y, captainId: cap.id, captainName: cap.name, shipName: cap.shipName,
    time: universe.time, modules: SLOTS.map((s) => ship.slots[s]).filter(Boolean).map((m) => ({ ...m })),
    cargo: ship.cargo.map((m) => ({ ...m })), credits: ship.credits, salvaged: false });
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
  if (game.over) return;
  game.time += dt;
  game.universe.time += dt;
  const { g, ship } = game, st = shipStats(ship);

  if (st.scoop > 0 && nearStar(g, ship.x, ship.y, 2) && ship.fuel < st.fuelCap) {
    ship.fuel = Math.min(st.fuelCap, ship.fuel + st.scoop * dt);
    if (!game.flags.scooping) log(game, 'Fuel scoop engaged: skimming stellar plasma.', S.byellow);
    game.flags.scooping = true;
  } else game.flags.scooping = false;
  if (ship.fuel > st.fuelCap) ship.fuel = st.fuelCap;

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

// station services ---------------------------------------------------------
function refuel(game) {
  const { ship } = game, st = shipStats(ship);
  if (!ship.docked) return log(game, 'Refuelling requires a station.', S.byellow);
  const units = Math.min(Math.floor(st.fuelCap - ship.fuel), Math.floor(ship.credits / 2));
  if (units <= 0) return log(game, ship.fuel >= st.fuelCap - 1 ? 'Tanks already full.' : 'Not enough credits.', S.byellow);
  ship.fuel += units; ship.credits -= units * 2;
  log(game, `Refuelled ${units} units for ${units * 2}cr.`, S.bgreen);
}

function repair(game) {
  const { ship } = game;
  if (!ship.docked) return log(game, 'Repairs require a station.', S.byellow);
  const hp = Math.min(Math.ceil(ship.maxHull - ship.hull), Math.floor(ship.credits / 3));
  if (hp <= 0) return log(game, ship.hull >= ship.maxHull ? 'Hull is intact.' : 'Not enough credits.', S.byellow);
  ship.hull = Math.min(ship.maxHull, ship.hull + hp); ship.credits -= hp * 3;
  log(game, `Repaired ${hp} hull for ${hp * 3}cr.`, S.bgreen);
}

function upgrade(game, slot) {
  const { ship } = game, m = ship.slots[slot];
  if (!ship.docked) return log(game, 'Upgrades require a station.', S.byellow);
  if (!m) return log(game, 'Slot is empty.', S.byellow);
  if (m.level >= MAX_LEVEL) return log(game, `${CATALOG[m.id].name} is already Mk${MAX_LEVEL}.`, S.byellow);
  const cost = upgradeCost(m);
  if (ship.credits < cost) return log(game, `Upgrade costs ${cost}cr; you have ${ship.credits}cr.`, S.bred);
  ship.credits -= cost; m.level++;
  log(game, `${CATALOG[m.id].name} upgraded to Mk${m.level}.`, S.bgreen);
}

function buy(game, i) {
  const { ship } = game, stn = ship.docked, item = stn && stn.shop[i];
  if (!item) return;
  const price = buyPrice(item);
  if (ship.credits < price) return log(game, `${CATALOG[item.id].name} costs ${price}cr.`, S.bred);
  ship.credits -= price;
  ship.cargo.push(mod(item.id, item.level));
  stn.shop.splice(i, 1);
  log(game, `Bought ${CATALOG[item.id].name} Mk${item.level}. It is in the cargo hold.`, S.bgreen);
}

function sell(game, cargoIdx) {
  const { ship } = game, m = ship.cargo[cargoIdx];
  if (!ship.docked || !m) return;
  const value = Math.round(buyPrice(m) * 0.4);
  ship.cargo.splice(cargoIdx, 1);
  ship.credits += value;
  log(game, `Sold ${CATALOG[m.id].name} Mk${m.level} for ${value}cr.`, S.bgreen);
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

function emergencyTow(game) {
  const { g, ship } = game;
  if (ship.fuel > 0.5 || ship.course || ship.docked) return log(game, 'Beacon only works when adrift with empty tanks.', S.byellow);
  const stn = g.stations.slice().sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];
  const fee = Math.min(ship.credits, 150);
  ship.credits -= fee; ship.x = stn.x; ship.y = stn.y; ship.fuel = 15;
  log(game, `A tug hauls you to ${stn.name}. Fee: ${fee}cr.`, S.byellow);
  dock(game, stn);
  reveal(game);
}

module.exports = { enterSystem, bodyKnowledge, survey, newCaptainGame, newGame, captainOf, nearestPlace, captainLost,
  log, poiAt, addWaypoint, engage, allStop, dock, enterCell, update, refuel, repair, upgrade, buy, sell,
  install, emergencyTow };
