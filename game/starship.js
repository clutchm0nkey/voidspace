#!/usr/bin/env node
'use strict';
/*
 * VOIDWRIGHT - ASCII starship prototype
 *
 *   node starship.js                    main menu
 *   node starship.js --seed 42          New Universe uses galaxy 42
 *   node starship.js --data-dir <path>  keep saves and settings there
 *                                       (default: ~/.voidspace)
 *   node starship.js --selftest         headless simulation check
 *
 * You never steer directly. Open the NAV MAP, plot waypoints, engage,
 * and the ship flies the route itself. Modules decide how well it does that.
 * A save is a universe: it outlives its captains.
 * Needs a terminal of at least 80x24. No dependencies.
 */
const readline = require('readline');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ---------------------------------------------------------------- utilities
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const SQ2 = Math.SQRT2;
const E = '\x1b[';
const S = {
  dim: E + '2m', bold: E + '1m', inv: E + '7m',
  red: E + '31m', green: E + '32m', yellow: E + '33m', blue: E + '34m',
  magenta: E + '35m', cyan: E + '36m', white: E + '37m', gray: E + '90m',
  bred: E + '91m', bgreen: E + '92m', byellow: E + '93m', bblue: E + '94m',
  bmagenta: E + '95m', bcyan: E + '96m', bwhite: E + '97m',
};

// ------------------------------------------------------------------ screen
class Screen {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.ch = new Array(w * h).fill(' ');
    this.st = new Array(w * h).fill('');
  }
  put(x, y, text, style = '') {
    if (y < 0 || y >= this.h) return;
    text = String(text);
    for (let i = 0; i < text.length; i++) {
      const xx = x + i;
      if (xx < 0 || xx >= this.w) continue;
      this.ch[y * this.w + xx] = text[i];
      this.st[y * this.w + xx] = style;
    }
  }
  hline(x, y, w, c, style) { this.put(x, y, c.repeat(Math.max(0, w)), style); }
  toAnsi() {
    let out = '';
    for (let y = 0; y < this.h; y++) {
      out += `${E}${y + 1};1H`;
      let cur = null;
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        if (this.st[i] !== cur) { cur = this.st[i]; out += E + '0m' + cur; }
        out += this.ch[i];
      }
    }
    return out + E + '0m';
  }
  toPlain() {
    const rows = [];
    for (let y = 0; y < this.h; y++) rows.push(this.ch.slice(y * this.w, (y + 1) * this.w).join('').replace(/\s+$/, ''));
    return rows.join('\n');
  }
}

// ----------------------------------------------------------------- modules
const SLOTS = ['engine', 'reactor', 'nav', 'sensors', 'shield', 'utility'];
const SLOT_LABEL = { engine: 'ENGINE', reactor: 'REACTOR', nav: 'NAV', sensors: 'SENSORS', shield: 'SHIELD', utility: 'UTILITY' };
const SLOT_CODE = { engine: 'EN', reactor: 'RX', nav: 'NV', sensors: 'SN', shield: 'SH', utility: 'UT' };
const MAX_LEVEL = 3;

// stats(level) returns the numbers the module contributes; describe() turns them into text.
const CATALOG = {
  ion_drive: {
    name: 'Ion Drive', slot: 'engine', power: 2, price: 200, desc: 'Slow and frugal.',
    stats: (l) => ({ speed: 2 + l, fuelPerCell: 0.6 - 0.1 * l }),
    describe: (s) => `Speed ${s.speed} cells/s, ${s.fuelPerCell.toFixed(2)} fuel/cell`,
  },
  fusion_thruster: {
    name: 'Fusion Thruster', slot: 'engine', power: 4, price: 450, desc: 'Fast and thirsty.',
    stats: (l) => ({ speed: 5 + 2 * l, fuelPerCell: 1.6 - 0.2 * l }),
    describe: (s) => `Speed ${s.speed} cells/s, ${s.fuelPerCell.toFixed(2)} fuel/cell`,
  },
  fission: {
    name: 'Fission Reactor', slot: 'reactor', power: 0, price: 300, desc: 'Reliable baseline power.',
    stats: (l) => ({ powerOut: 6 + 3 * l }),
    describe: (s) => `Generates ${s.powerOut} power`,
  },
  cold_fusion: {
    name: 'Cold Fusion Core', slot: 'reactor', power: 0, price: 900, desc: 'Power for big loadouts.',
    stats: (l) => ({ powerOut: 12 + 4 * l }),
    describe: (s) => `Generates ${s.powerOut} power`,
  },
  nav_basic: {
    name: 'Nav Computer', slot: 'nav', power: 1, price: 150, desc: 'Plots straight lines. Ignores hazards.',
    stats: (l) => ({ waypoints: l + 1, range: 15 + 10 * l, smart: false }),
    describe: (s) => `${s.waypoints} waypoints, leg range ${s.range}, direct routing`,
  },
  nav_tactical: {
    name: 'Tactical Navigator', slot: 'nav', power: 2, price: 500, desc: 'Routes around asteroids/nebulae.',
    stats: (l) => ({ waypoints: 2 + 2 * l, range: 30 + 15 * l, smart: true }),
    describe: (s) => `${s.waypoints} waypoints, leg range ${s.range}, avoids hazards`,
  },
  sensor_array: {
    name: 'Sensor Array', slot: 'sensors', power: 1, price: 150, desc: 'Charts nearby space.',
    stats: (l) => ({ radius: 3 + 2 * l, nebulaSight: false }),
    describe: (s) => `Scan radius ${s.radius} (1 inside nebulae)`,
  },
  deep_scanner: {
    name: 'Deep Scanner', slot: 'sensors', power: 3, price: 550, desc: 'Long range, sees through nebulae.',
    stats: (l) => ({ radius: 7 + 3 * l, nebulaSight: true }),
    describe: (s) => `Scan radius ${s.radius}, works in nebulae`,
  },
  deflector: {
    name: 'Deflector Shield', slot: 'shield', power: 2, price: 350, desc: 'Shrugs off rocks.',
    stats: (l) => ({ absorb: Math.min(0.9, 0.25 + 0.2 * l) }),
    describe: (s) => `Absorbs ${Math.round(s.absorb * 100)}% asteroid damage`,
  },
  fuel_scoop: {
    name: 'Fuel Scoop', slot: 'utility', power: 1, price: 250, desc: 'Skims fuel from stars.',
    stats: (l) => ({ scoop: 1.5 * l }),
    describe: (s) => `+${s.scoop} fuel/s within 2 cells of a star`,
  },
  aux_tank: {
    name: 'Auxiliary Tank', slot: 'utility', power: 0, price: 200, desc: 'More fuel, no power draw.',
    stats: (l) => ({ fuelCapBonus: 40 * l }),
    describe: (s) => `+${s.fuelCapBonus} fuel capacity`,
  },
};
const mod = (id, level = 1) => ({ id, level, on: true });
const upgradeCost = (m) => Math.round(CATALOG[m.id].price * 0.6 * m.level);
const buyPrice = (item) => Math.round(CATALOG[item.id].price * (1 + 0.8 * (item.level - 1)));

function shipStats(ship) {
  // Defaults = what you get with an empty or unpowered slot.
  const s = { speed: 0, fuelPerCell: 1, powerOut: 0, powerUse: 0, waypoints: 1, range: 8, smart: false,
    radius: 1, nebulaSight: false, absorb: 0, scoop: 0, fuelCapBonus: 0 };
  for (const slot of SLOTS) {
    const m = ship.slots[slot];
    if (!m) continue;
    const def = CATALOG[m.id];
    if (slot === 'reactor') { Object.assign(s, def.stats(m.level)); continue; }
    if (!m.on) continue;
    s.powerUse += def.power;
    Object.assign(s, def.stats(m.level));
  }
  s.fuelCap = 100 + s.fuelCapBonus;
  s.powerOk = s.powerUse <= s.powerOut;
  return s;
}

// ------------------------------------------------------------------ galaxy
const MW = 120, MH = 60;
const T = { SPACE: 0, STAR: 1, PLANET: 2, STATION: 3, ASTEROID: 4, NEBULA: 5 };
const TILE = {
  [T.SPACE]: { ch: '.', st: S.gray, name: 'Open space' },
  [T.STAR]: { ch: '*', st: S.bold + S.byellow, name: 'Star' },
  [T.PLANET]: { ch: 'o', st: S.bgreen, name: 'Planet' },
  [T.STATION]: { ch: '#', st: S.bold + S.bmagenta, name: 'Station' },
  [T.ASTEROID]: { ch: '%', st: S.yellow, name: 'Asteroid field' },
  [T.NEBULA]: { ch: '~', st: S.blue, name: 'Nebula' },
};
const SYL = ['ka', 'ze', 'tor', 'vex', 'li', 'an', 'mon', 'dra', 'qui', 'sol', 'nar', 'ith', 'ul', 'bel', 'cor', 'ny', 'os', 'rha', 'tes', 'pho'];
const ROMAN = ['I', 'II', 'III', 'IV'];
const inb = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH;
const idx = (x, y) => y * MW + x;

// Name from 2-3 syllables, using whatever seeded generator is passed in.
function randomName(rnd) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  let n = '';
  for (let i = ri(2, 3); i > 0; i--) n += SYL[ri(0, SYL.length - 1)];
  return n[0].toUpperCase() + n.slice(1);
}
const UNIVERSE_SUFFIX = ['Sector', 'Reach', 'Expanse', 'Cluster', 'Drift'];
const SHIP_PREFIX = ['ISV', 'CSV', 'RSV', 'MSV'];
const randomUniverseName = (rnd) => `${randomName(rnd)} ${UNIVERSE_SUFFIX[Math.floor(rnd() * UNIVERSE_SUFFIX.length)]}`;
const randomCaptainName = (rnd) => `${randomName(rnd)} ${randomName(rnd)}`;

function genGalaxy(seed) {
  const rnd = mulberry32(seed);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[ri(0, arr.length - 1)];
  const name = () => randomName(rnd);
  const g = { tiles: new Uint8Array(MW * MH), known: new Uint8Array(MW * MH), pois: new Map(), stars: [], stations: [] };

  const blob = (type, count, size) => {
    for (let i = 0; i < count; i++) {
      let x = ri(0, MW - 1), y = ri(0, MH - 1);
      for (let k = 0; k < size; k++) {
        g.tiles[idx(x, y)] = type;
        x = clamp(x + ri(-1, 1), 0, MW - 1);
        y = clamp(y + ri(-1, 1), 0, MH - 1);
      }
    }
  };
  blob(T.NEBULA, 6, 260);
  blob(T.ASTEROID, 14, 60);

  const farFrom = (list, x, y, d) => list.every((p) => Math.hypot(p.x - x, p.y - y) >= d);
  const free = (x, y) => inb(x, y) && ![T.STAR, T.PLANET, T.STATION].includes(g.tiles[idx(x, y)]);

  for (let a = 0; a < 3000 && g.stars.length < 26; a++) {
    const x = ri(3, MW - 4), y = ri(3, MH - 4);
    if (!farFrom(g.stars, x, y, 10)) continue;
    const star = { x, y, type: T.STAR, name: name() };
    g.stars.push(star);
    g.tiles[idx(x, y)] = T.STAR;
    g.known[idx(x, y)] = 1; // stars are visible from anywhere
    g.pois.set(idx(x, y), star);
    const planets = ri(0, 3);
    for (let p = 0, n = 0; p < planets; p++) {
      for (let tries = 0; tries < 12; tries++) {
        const ang = rnd() * Math.PI * 2, d = ri(3, 5);
        const px = Math.round(x + Math.cos(ang) * d), py = Math.round(y + Math.sin(ang) * d);
        if (!free(px, py)) continue;
        g.tiles[idx(px, py)] = T.PLANET;
        g.pois.set(idx(px, py), { x: px, y: py, type: T.PLANET, name: `${star.name} ${ROMAN[n++]}`, surveyed: false });
        break;
      }
    }
  }

  const allIds = Object.keys(CATALOG);
  for (let a = 0; a < 4000 && g.stations.length < 10; a++) {
    const x = ri(2, MW - 3), y = ri(2, MH - 3);
    if (!free(x, y) || !farFrom(g.stars, x, y, 4) || !farFrom(g.stations, x, y, 14)) continue;
    const shop = [];
    for (let k = 0; k < 4; k++) shop.push({ id: pick(allIds), level: rnd() < 0.3 ? 2 : 1 });
    const stn = { x, y, type: T.STATION, name: `${name()} ${pick(['Station', 'Outpost', 'Dock', 'Hub'])}`, shop };
    g.stations.push(stn);
    g.tiles[idx(x, y)] = T.STATION;
    g.known[idx(x, y)] = 1; // stations are on the charts
    g.pois.set(idx(x, y), stn);
  }
  const cx = MW / 2, cy = MH / 2;
  g.start = g.stations.slice().sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  return g;
}

function nearStar(g, x, y, r) {
  return g.stars.some((s) => Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) <= r);
}

// --------------------------------------------------------------- pathing
// A* over 8 directions. "Smart" nav weighs hazards; basic nav treats every cell the same.
function astar(g, sx, sy, tx, ty, smart) {
  if (!inb(tx, ty) || g.tiles[idx(tx, ty)] === T.STAR) return null;
  const N = MW * MH, gs = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1, r = l + 1; let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m;
      }
    }
    return top;
  };
  const h = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy); };
  const cost = (i) => {
    if (!smart) return 1;
    if (!g.known[i]) return 1.2;
    const t = g.tiles[i];
    return t === T.ASTEROID ? 8 : t === T.NEBULA ? 2.5 : 1;
  };
  const s = idx(sx, sy), t = idx(tx, ty);
  gs[s] = 0; push(h(sx, sy), s);
  while (heap.length) {
    const [, cur] = pop();
    if (closed[cur]) continue;
    if (cur === t) break;
    closed[cur] = 1;
    const cx = cur % MW, cy = (cur / MW) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (!inb(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (closed[ni] || g.tiles[ni] === T.STAR) continue;
      const ng = gs[cur] + (dx && dy ? SQ2 : 1) * cost(ni);
      if (ng < gs[ni]) { gs[ni] = ng; from[ni] = cur; push(ng + h(nx, ny), ni); }
    }
  }
  if (gs[t] === Infinity) return null;
  const path = [];
  for (let c = t; c !== s; c = from[c]) path.push([c % MW, (c / MW) | 0]);
  return path.reverse();
}

function planRoute(game, start, points) {
  const st = shipStats(game.ship);
  let route = [], cur = start;
  for (const p of points) {
    const leg = astar(game.g, cur.x, cur.y, p.x, p.y, st.smart);
    if (!leg) return null;
    route = route.concat(leg);
    cur = p;
  }
  return route;
}

function routeEstimate(game, start, route) {
  const st = shipStats(game.ship);
  let fuel = 0, time = 0, px = start.x, py = start.y;
  for (const [x, y] of route) {
    const d = x !== px && y !== py ? SQ2 : 1;
    fuel += d * st.fuelPerCell;
    time += st.speed > 0 ? d / (st.speed * (game.g.tiles[idx(px, py)] === T.NEBULA ? 0.6 : 1)) : Infinity;
    px = x; py = y;
  }
  return { fuel, time, cells: route.length };
}

// ------------------------------------------------------------------- game
// A universe is a galaxy (seed) plus everything that changed in it. It outlives
// its captains. While playing, surveyed planets and station stock live on the
// galaxy objects in game.g; syncWorld() copies them into universe.world.
function newUniverse(seed, name) {
  return { name, folder: null, seed, time: 0, nextCaptainId: 1, registry: [],
    world: { surveyed: {}, shops: null, wrecks: [], history: [] } };
}

// The galaxy as this universe has left it: regenerated from the seed, then the world applied.
function buildGalaxy(universe) {
  const g = genGalaxy(universe.seed);
  for (const [k, v] of Object.entries(universe.world.surveyed)) {
    const p = g.pois.get(Number(k));
    if (p && p.type === T.PLANET) p.surveyed = v;
  }
  if (universe.world.shops) g.stations.forEach((s, i) => { if (universe.world.shops[i]) s.shop = universe.world.shops[i].map((it) => ({ ...it })); });
  return g;
}

function syncWorld(game) {
  const w = game.universe.world, surveyed = {};
  for (const [k, p] of game.g.pois) if (p.type === T.PLANET && p.surveyed) surveyed[k] = p.surveyed;
  w.surveyed = surveyed;
  w.shops = game.g.stations.map((s) => s.shop.map((it) => ({ ...it })));
}

function history(universe, type, text, captainId = null) {
  universe.world.history.push({ time: Math.round(universe.time * 10) / 10, type, text, captainId });
}

// A fresh captain and ship at the universe's start station, with blank charts.
function newCaptainGame(universe, captainName) {
  const g = buildGalaxy(universe);
  const id = universe.nextCaptainId++;
  const nameRnd = mulberry32((universe.seed + id * 7919) >>> 0);
  const shipName = `${SHIP_PREFIX[Math.floor(nameRnd() * SHIP_PREFIX.length)]} ${randomName(nameRnd)}`;
  universe.registry.push({ id, name: captainName, shipName, startedAt: universe.time, endedAt: null, status: 'active',
    death: null, final: null, record: {} });
  const ship = {
    x: g.start.x, y: g.start.y, hull: 100, maxHull: 100, fuel: 70, credits: 400, surveys: 0,
    slots: { engine: mod('ion_drive'), reactor: mod('fission'), nav: mod('nav_basic'), sensors: mod('sensor_array'), shield: null, utility: mod('fuel_scoop') },
    cargo: [mod('fusion_thruster'), mod('deflector')],
    plan: [],        // waypoints being plotted on the map
    course: null,    // { waypoints, route } the ship is flying
    progress: 0,
    docked: g.start,
  };
  const game = { seed: universe.seed, universe, captainId: id, g, ship, log: [], time: 0, over: false, flags: {}, pending: {} };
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
  universe.world.wrecks.push({ x: ship.x, y: ship.y, captainId: cap.id, captainName: cap.name, shipName: cap.shipName,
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
    const pay = ship.surveys * 60;
    ship.credits += pay;
    log(game, `Sold ${ship.surveys} planetary survey(s) for ${pay}cr.`, S.bgreen);
    ship.surveys = 0;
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
  }
  const p = poiAt(game, ship.x, ship.y);
  if (p && p.type === T.PLANET) {
    if (!p.surveyed) {
      p.surveyed = { by: game.captainId, time: Math.round(game.universe.time * 10) / 10 };
      ship.surveys++;
      history(game.universe, 'survey', `Capt. ${captainOf(game).name} made the first survey of ${p.name}.`, game.captainId);
      log(game, `Surveyed ${p.name}. Sell survey data at any station.`, S.bgreen);
    } else if (p.surveyed.by !== game.captainId && game.flags.lastSurveyMsg !== p) {
      const by = game.universe.registry.find((c) => c.id === p.surveyed.by);
      log(game, `${p.name} was already surveyed by Capt. ${by ? by.name : 'unknown'}. No data to sell.`, S.gray);
    }
    game.flags.lastSurveyMsg = p;
  }
  const c = ship.course;
  if (c && c.waypoints.length && c.waypoints[0].x === ship.x && c.waypoints[0].y === ship.y) {
    c.waypoints.shift();
    if (c.waypoints.length) log(game, `Waypoint reached. ${c.waypoints.length} to go.`, S.green);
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

// ------------------------------------------------------------------- saves
// <dataDir>/settings.json and <dataDir>/saves/<universe-folder>/universe.json (+ universe.prev.json).
const SAVE_VERSION = 1;
const DEFAULT_SETTINGS = { version: 1, autosaveOnDock: true };
const defaultDataDir = () => path.join(os.homedir(), '.voidspace');
const savesDir = (dataDir) => path.join(dataDir, 'saves');

// Write to a temp file, keep the old file as a backup, then swap the new one in.
function writeJsonAtomic(file, obj, prevFile = null) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  if (prevFile && fs.existsSync(file)) fs.copyFileSync(file, prevFile);
  fs.renameSync(tmp, file);
}

function loadSettings(dataDir) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    if (s && s.version === 1) return { ...DEFAULT_SETTINGS, ...s };
  } catch (_) { /* missing or unreadable: use defaults */ }
  return { ...DEFAULT_SETTINGS };
}
function saveSettings(dataDir, settings) {
  try { writeJsonAtomic(path.join(dataDir, 'settings.json'), settings); return null; } catch (e) { return e.message; }
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'universe';
}
function uniqueFolder(dataDir, name) {
  const base = slugify(name);
  let folder = base;
  for (let n = 2; fs.existsSync(path.join(savesDir(dataDir), folder)); n++) folder = `${base}-${n}`;
  return folder;
}
// A folder name from the list is only ever a single, plain path segment.
function folderPath(dataDir, folder) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(folder)) throw new Error(`Bad universe folder name: ${folder}`);
  return path.join(savesDir(dataDir), folder);
}

function serializeUniverse(game, savedAt) {
  syncWorld(game);
  const { universe, ship, g } = game, cap = captainOf(game), alive = cap && cap.status === 'active';
  const u = { ...universe };
  delete u.folder; // the folder is where the file lives, not part of it
  const lost = universe.registry.filter((c) => c.status === 'dead').length;
  const location = ship.docked ? ship.docked.name : `near ${nearestPlace(g, ship.x, ship.y).name}`;
  return {
    version: SAVE_VERSION,
    meta: { name: universe.name, savedAt, seed: universe.seed, time: Math.round(universe.time), lost,
      captain: alive ? { name: cap.name, shipName: cap.shipName, location, credits: ship.credits, hull: Math.ceil(ship.hull) } : null },
    universe: u,
    captain: alive ? {
      id: cap.id, time: game.time, log: game.log,
      known: Buffer.from(g.known.buffer, g.known.byteOffset, g.known.byteLength).toString('base64'),
      ship: { ...ship, docked: ship.docked ? g.stations.indexOf(ship.docked) : -1 },
    } : null,
  };
}

function saveUniverse(dataDir, game, now = Date.now()) {
  try {
    if (!game.universe.folder) game.universe.folder = uniqueFolder(dataDir, game.universe.name);
    const dir = folderPath(dataDir, game.universe.folder);
    writeJsonAtomic(path.join(dir, 'universe.json'), serializeUniverse(game, new Date(now).toISOString()), path.join(dir, 'universe.prev.json'));
    return null;
  } catch (e) { return e.message; }
}

function readSave(dataDir, folder) {
  const data = JSON.parse(fs.readFileSync(path.join(folderPath(dataDir, folder), 'universe.json'), 'utf8'));
  if (!data || data.version !== SAVE_VERSION || !data.universe || !data.meta) throw new Error('unknown save format');
  return data;
}

function universeFromSave(data, folder) {
  const u = JSON.parse(JSON.stringify(data.universe));
  u.folder = folder;
  return u;
}

// The living captain's game, or null if the universe has none (dead captains never load).
function gameFromSave(data, folder) {
  if (!data.captain) return null;
  const universe = universeFromSave(data, folder), c = data.captain;
  if (!universe.registry.some((r) => r.id === c.id && r.status === 'active')) return null;
  const g = buildGalaxy(universe);
  const known = Buffer.from(c.known, 'base64');
  if (known.length !== MW * MH) throw new Error('star charts are damaged');
  g.known.set(known);
  const ship = JSON.parse(JSON.stringify(c.ship));
  ship.docked = ship.docked >= 0 ? g.stations[ship.docked] : null;
  return { seed: universe.seed, universe, captainId: c.id, g, ship, log: c.log || [], time: c.time || 0,
    over: false, flags: {}, pending: {} };
}

function loadUniverse(dataDir, folder) { return gameFromSave(readSave(dataDir, folder), folder); }

// Every universe folder, newest save first; unreadable ones last with an error.
function listUniverses(dataDir) {
  let folders = [];
  try { folders = fs.readdirSync(savesDir(dataDir), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; }
  const out = [];
  for (const folder of folders) {
    let file;
    try { file = path.join(folderPath(dataDir, folder), 'universe.json'); } catch (_) { continue; }
    if (!fs.existsSync(file)) continue;
    try { out.push({ folder, meta: readSave(dataDir, folder).meta, error: null }); } catch (e) { out.push({ folder, meta: null, error: e.message }); }
  }
  return out.sort((a, b) => (b.meta ? b.meta.savedAt : '').localeCompare(a.meta ? a.meta.savedAt : ''));
}

function deleteUniverse(dataDir, folder) {
  try { fs.rmSync(folderPath(dataDir, folder), { recursive: true, force: true }); return null; } catch (e) { return e.message; }
}

// --------------------------------------------------------------------- UI
function newUI() {
  // options: the in-game options menu ({ sel }) while it is open; the game is paused meanwhile.
  return { view: 'bridge', mode: 'slots', slotSel: 0, listSel: 0, cursor: null, tabIdx: -1, options: null, msg: null };
}

const SHIP_ART = [
  '            /\\',
  '           /  \\',
  '          / NV \\',
  '         |------|',
  '         |  SN  |',
  '    _____|------|_____',
  '   / SH  |  RX  |  UT \\',
  '  <______|------|______>',
  '         |  EN  |',
  '          \\____/',
];

function bar(v, max, n) { const f = Math.round(clamp(v / max, 0, 1) * n); return '#'.repeat(f) + '-'.repeat(n - f); }
function levelStyle(frac) { return frac > 0.6 ? S.bgreen : frac > 0.3 ? S.byellow : S.bred; }
function fit(s, n) { s = String(s); return s.length > n ? s.slice(0, Math.max(0, n - 1)) + '~' : s.padEnd(n); }

function statusText(game) {
  const { ship, g } = game;
  if (game.over) return ['DESTROYED', S.bred];
  if (ship.docked) return [`Docked: ${ship.docked.name}`, S.bmagenta];
  if (ship.course) {
    const est = routeEstimate(game, ship, ship.course.route);
    return shipStats(ship).powerOk ? [`En route  ETA ${est.time.toFixed(1)}s`, S.bgreen] : ['Stalled: power deficit', S.bred];
  }
  if (ship.fuel <= 0.5) return ['ADRIFT', S.bred];
  return [`Holding ${TILE[g.tiles[idx(ship.x, ship.y)]].name}`, S.bcyan];
}

function drawHud(scr, game, ui) {
  const { ship } = game, st = shipStats(ship);
  let x = 1;
  const seg = (t, s) => { scr.put(x, 0, t, s); x += t.length; };
  seg('HULL ', S.gray); seg(`[${bar(ship.hull, ship.maxHull, 8)}]`, levelStyle(ship.hull / ship.maxHull)); seg(` ${Math.ceil(ship.hull)}  `, S.white);
  seg('FUEL ', S.gray); seg(`[${bar(ship.fuel, st.fuelCap, 8)}]`, levelStyle(ship.fuel / st.fuelCap)); seg(` ${Math.floor(ship.fuel)}/${st.fuelCap}  `, S.white);
  seg('PWR ', S.gray); seg(`${st.powerUse}/${st.powerOut}  `, st.powerOk ? S.bgreen : S.bold + S.bred);
  seg('CR ', S.gray); seg(`${ship.credits}  `, S.byellow);
  seg('DATA ', S.gray); seg(`${ship.surveys}`, S.bgreen);

  scr.put(1, 1, ' 1 BRIDGE ', ui.view === 'bridge' ? S.inv + S.bcyan : S.gray);
  scr.put(12, 1, ' 2 NAV MAP ', ui.view === 'map' ? S.inv + S.bcyan : S.gray);
  const [txt, sty] = statusText(game);
  scr.put(Math.max(25, scr.w - txt.length - 2), 1, txt, sty);
}

function drawBridge(scr, game, ui, top, bottom) {
  const { ship, g } = game, st = shipStats(ship);
  const ax = 2, ay = top + 1;
  SHIP_ART.forEach((line, i) => scr.put(ax, ay + i, line, S.white));
  SLOTS.forEach((slot, i) => {
    const code = SLOT_CODE[slot];
    const li = SHIP_ART.findIndex((l) => l.includes(code));
    const m = ship.slots[slot];
    let sty = !m ? S.gray : slot === 'reactor' || m.on ? S.bold + S.bgreen : S.bred;
    if (ui.slotSel === i) sty = S.inv + sty;
    scr.put(ax + SHIP_ART[li].indexOf(code), ay + li, code, sty);
  });
  if (ship.course && st.powerOk) {
    const f = Math.floor(game.time * 10) % 3;
    scr.put(ax + 11, ay + 10, ["''''", 'vVVv', ':;;:'][f], f === 1 ? S.bred : S.byellow);
  }
  const iy = ay + 12;
  if (iy <= bottom) scr.put(1, iy, `Spd ${st.speed}  Scan ${st.radius}  Shld ${Math.round(st.absorb * 100)}%`, S.gray);
  if (iy + 1 <= bottom) scr.put(1, iy + 1, `Nav ${st.waypoints}wp r${st.range} ${st.smart ? 'smart' : 'direct'}`, S.gray);
  if (iy + 2 <= bottom) scr.put(1, iy + 2, `Pos ${ship.x},${ship.y} ${TILE[g.tiles[idx(ship.x, ship.y)]].name}`, S.gray);
  for (let y = top; y <= bottom; y++) scr.put(30, y, '|', S.gray);

  const px = 32, pw = scr.w - px - 1;
  let y = top;
  scr.put(px, y, 'MODULE SLOTS', S.bold + S.bwhite);
  scr.put(px + pw - 7, y++, 'PWR', S.gray);
  SLOTS.forEach((slot, i) => {
    const m = ship.slots[slot], sel = ui.slotSel === i && ui.mode === 'slots';
    const base = sel ? S.inv : '';
    scr.put(px, y, sel ? '>' : ' ', S.bcyan);
    scr.put(px + 2, y, fit(SLOT_LABEL[slot], 8), base + S.bwhite);
    if (!m) scr.put(px + 11, y, fit('-- empty --', pw - 11), base + S.gray);
    else {
      const def = CATALOG[m.id];
      scr.put(px + 11, y, fit(`${def.name} Mk${m.level}`, 22), base + S.white);
      const p = slot === 'reactor' ? `+${def.stats(m.level).powerOut}` : `-${def.power}`;
      scr.put(px + pw - 8, y, p.padStart(3), slot === 'reactor' ? S.bgreen : S.byellow);
      if (slot !== 'reactor') scr.put(px + pw - 4, y, m.on ? ' ON' : 'OFF', m.on ? S.bgreen : S.bred);
    }
    y++;
  });
  y++;
  const slot = SLOTS[ui.slotSel], m = ship.slots[slot];

  if (ui.mode === 'swap') {
    scr.put(px, y++, `REFIT ${SLOT_LABEL[slot]}`, S.bold + S.bcyan);
    const opts = swapOptions(ship, slot);
    if (!opts.length) scr.put(px + 2, y++, 'No compatible modules in cargo.', S.gray);
    opts.forEach((o, i) => {
      if (y > bottom) return;
      const sel = i === ui.listSel;
      const label = o === null ? '(unequip to cargo)' : `${CATALOG[ship.cargo[o].id].name} Mk${ship.cargo[o].level}  ${CATALOG[ship.cargo[o].id].describe(CATALOG[ship.cargo[o].id].stats(ship.cargo[o].level))}`;
      scr.put(px, y, sel ? '>' : ' ', S.bcyan);
      scr.put(px + 2, y++, fit(label, pw - 2), (sel ? S.inv : '') + S.white);
    });
    return;
  }
  if (ui.mode === 'shop') {
    const stn = ship.docked;
    scr.put(px, y++, `MARKET: ${stn.name}`, S.bold + S.bmagenta);
    const rows = shopRows(ship);
    rows.forEach((r, i) => {
      if (y > bottom) return;
      const sel = i === ui.listSel;
      scr.put(px, y, sel ? '>' : ' ', S.bcyan);
      scr.put(px + 2, y++, fit(r.label, pw - 2), (sel ? S.inv : '') + (r.kind === 'buy' ? S.white : S.gray));
    });
    if (!rows.length) scr.put(px + 2, y, 'Nothing to trade.', S.gray);
    return;
  }

  if (m) {
    const def = CATALOG[m.id];
    scr.put(px, y++, fit(`${def.name} Mk${m.level} - ${def.desc}`, pw), S.bold + S.bcyan);
    scr.put(px + 2, y++, fit(def.describe(def.stats(m.level)), pw - 2), S.white);
    const up = m.level >= MAX_LEVEL ? 'Max level.' : ship.docked ? `U: upgrade to Mk${m.level + 1} for ${upgradeCost(m)}cr` : `Upgrade Mk${m.level + 1}: ${upgradeCost(m)}cr (dock first)`;
    scr.put(px + 2, y++, fit(up, pw - 2), S.gray);
  } else {
    scr.put(px, y++, `${SLOT_LABEL[slot]} slot is empty.`, S.gray);
    scr.put(px + 2, y++, 'ENTER to fit a module from cargo.', S.gray);
    y++;
  }
  y++;
  if (y <= bottom) scr.put(px, y++, `CARGO HOLD (${ship.cargo.length})`, S.bold + S.bwhite);
  ship.cargo.forEach((c, i) => {
    if (y > bottom) return;
    if (y === bottom && i < ship.cargo.length - 1) { scr.put(px + 2, y++, `+${ship.cargo.length - i} more`, S.gray); return; }
    scr.put(px + 2, y++, fit(`${CATALOG[c.id].name} Mk${c.level} [${SLOT_LABEL[CATALOG[c.id].slot].toLowerCase()}]`, pw - 2), S.white);
  });
}

function swapOptions(ship, slot) {
  const opts = [];
  ship.cargo.forEach((c, i) => { if (CATALOG[c.id].slot === slot) opts.push(i); });
  if (ship.slots[slot] && slot !== 'reactor') opts.push(null);
  return opts;
}
function shopRows(ship) {
  const rows = [];
  ship.docked.shop.forEach((it, i) => rows.push({ kind: 'buy', i, label: `BUY  ${CATALOG[it.id].name} Mk${it.level} [${CATALOG[it.id].slot}] ${buyPrice(it)}cr` }));
  ship.cargo.forEach((c, i) => rows.push({ kind: 'sell', i, label: `SELL ${CATALOG[c.id].name} Mk${c.level} ${Math.round(buyPrice(c) * 0.4)}cr` }));
  return rows;
}

// Cache plan/preview routes so A* only runs when something changed.
function mapRoutes(game, ui) {
  const { ship } = game;
  const key = `${ship.x},${ship.y}|${ship.plan.map((p) => p.x + ',' + p.y).join(';')}|${ui.cursor.x},${ui.cursor.y}|${shipStats(ship).smart}`;
  if (ui.routeKey === key) return ui.routes;
  const plan = ship.plan.length ? planRoute(game, ship, ship.plan) : [];
  const last = ship.plan.length ? ship.plan[ship.plan.length - 1] : ship;
  const preview = last.x === ui.cursor.x && last.y === ui.cursor.y ? [] : astar(game.g, last.x, last.y, ui.cursor.x, ui.cursor.y, shipStats(ship).smart);
  ui.routeKey = key;
  ui.routes = { plan: plan || [], preview, last };
  return ui.routes;
}

function drawMap(scr, game, ui, top, bottom) {
  const { g, ship } = game, st = shipStats(ship);
  const sideW = 27, vw = scr.w - sideW, vh = bottom - top + 1;
  const cur = ui.cursor;
  const ox = clamp(cur.x - (vw >> 1), 0, Math.max(0, MW - vw));
  const oy = clamp(cur.y - (vh >> 1), 0, Math.max(0, MH - vh));
  const { plan, preview, last } = mapRoutes(game, ui);

  const overlay = new Map();
  if (preview) for (const [x, y] of preview) overlay.set(idx(x, y), ['+', S.gray]);
  for (const [x, y] of plan) overlay.set(idx(x, y), ['+', S.byellow]);
  if (ship.course) for (const [x, y] of ship.course.route) overlay.set(idx(x, y), ['+', S.green]);
  ship.plan.forEach((p, i) => overlay.set(idx(p.x, p.y), [String(i + 1), S.bold + S.byellow]));
  if (ship.course) ship.course.waypoints.forEach((p, i) => overlay.set(idx(p.x, p.y), [String(i + 1), S.bold + S.bgreen]));

  for (let vy = 0; vy < vh; vy++) for (let vx = 0; vx < vw; vx++) {
    const mx = ox + vx, my = oy + vy;
    let ch = ' ', sty = '';
    if (inb(mx, my)) {
      const i = idx(mx, my), t = g.tiles[i];
      if (g.known[i]) { ch = TILE[t].ch; sty = TILE[t].st; }
      if (overlay.has(i) && (t === T.SPACE || t === T.NEBULA || t === T.ASTEROID || !g.known[i])) [ch, sty] = overlay.get(i);
      if (t !== T.SPACE && t !== T.NEBULA && t !== T.ASTEROID && overlay.has(i) && /\d/.test(overlay.get(i)[0])) [ch, sty] = overlay.get(i);
      if (mx === ship.x && my === ship.y) { ch = '@'; sty = S.bold + S.bcyan; }
    } else { ch = ' '; }
    if (mx === cur.x && my === cur.y) sty = S.inv + (sty || S.white);
    scr.put(vx, top + vy, ch, sty);
  }

  // side panel
  const sx = vw + 1, sw = sideW - 2;
  for (let y = top; y <= bottom; y++) scr.put(vw, y, '|', S.gray);
  let y = top;
  const line = (t, s = S.white) => { if (y <= bottom) scr.put(sx, y++, fit(t, sw), s); };
  const ci = idx(cur.x, cur.y), p = g.pois.get(ci);
  line(`CURSOR ${cur.x},${cur.y}`, S.bold + S.bwhite);
  line(g.known[ci] ? TILE[g.tiles[ci]].name : 'Uncharted', g.known[ci] ? TILE[g.tiles[ci]].st || S.white : S.gray);
  line(p && g.known[ci] ? p.name + (p.type === T.PLANET ? (p.surveyed ? ' (surveyed)' : ' (unsurveyed)') : '') : '', S.bwhite);
  const leg = Math.hypot(cur.x - last.x, cur.y - last.y);
  const legOk = leg <= st.range && ship.plan.length < st.waypoints && preview;
  line(`Leg ${leg.toFixed(1)}/${st.range} ${legOk ? 'OK' : ship.plan.length >= st.waypoints ? 'FULL' : 'NO'}`, legOk ? S.bgreen : S.bred);
  y++;
  line(`PLAN ${ship.plan.length}/${st.waypoints} waypoints`, S.bold + S.byellow);
  ship.plan.slice(-3).forEach((wp, k) => {
    const n = ship.plan.length - Math.min(3, ship.plan.length) + k + 1, pp = poiAt(game, wp.x, wp.y);
    line(` ${n} ${pp && g.known[idx(wp.x, wp.y)] ? pp.name : wp.x + ',' + wp.y}`);
  });
  if (plan.length) {
    const est = routeEstimate(game, ship, plan);
    line(`Route ${est.cells}c  ETA ${est.time.toFixed(0)}s`);
    line(`Fuel ${est.fuel.toFixed(0)} of ${Math.floor(ship.fuel)}`, est.fuel > ship.fuel ? S.bred : S.white);
  }
  y++;
  if (ship.course) {
    const est = routeEstimate(game, ship, ship.course.route);
    line('ACTIVE COURSE', S.bold + S.bgreen);
    line(`${est.cells} cells, ${est.time.toFixed(0)}s left`, S.green);
  }
  y = Math.max(y, bottom - 1);
  line('@ship #stn o planet *star', S.gray);
  line('% rocks ~ nebula', S.gray);
}

// ---------------------------------------------------------------- controls
// Every key the player can press. The controls screen and the help line are both
// built from this table, so they cannot disagree.
//   ids  = key names handleKey reacts to (checked by the self-test for in-game groups)
//   help = short form for the help line; in = help-line contexts it appears in
const CONTROLS = [
  { group: 'Bridge', keys: 'Up / Down', ids: ['up', 'down'], action: 'Select a module slot', help: 'Up/Dn', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'Enter', ids: ['return', 'enter'], action: 'Refit the selected slot from cargo', help: 'Enter:refit', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'P', ids: ['p'], action: 'Power the selected module on or off', help: 'P:pwr', in: ['bridge', 'docked'] },
  { group: 'Docked', keys: 'U', ids: ['u'], action: 'Upgrade the selected module', help: 'U:upgrade', in: ['docked'] },
  { group: 'Docked', keys: 'S', ids: ['s'], action: 'Open the market', help: 'S:shop', in: ['docked'] },
  { group: 'Docked', keys: 'F', ids: ['f'], action: 'Refuel (2cr a unit)', help: 'F:fuel', in: ['docked'] },
  { group: 'Docked', keys: 'R', ids: ['r'], action: 'Repair the hull (3cr a point)', help: 'R:repair', in: ['docked'] },
  { group: 'Docked', keys: 'D', ids: ['d'], action: 'Undock', help: 'D:undock', in: ['docked'] },
  { group: 'Bridge', keys: 'M / 2 / Tab', ids: ['m', '2', 'tab'], action: 'Open the nav map', help: 'M:map', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'X', ids: ['x'], action: 'All stop', help: 'X:stop', in: ['bridge'] },
  { group: 'Bridge', keys: 'D', ids: ['d'], action: 'Dock at the station you are holding at', help: 'D:dock', in: ['bridge'] },
  { group: 'Bridge', keys: 'B', ids: ['b'], action: 'Emergency tow beacon (adrift, empty tanks)', help: 'B:beacon', in: ['bridge'] },
  { group: 'Bridge', keys: 'Esc', ids: ['escape'], action: 'Open the options menu' },
  { group: 'Nav map', keys: 'Arrows / WASD', ids: ['up', 'down', 'left', 'right', 'w', 'a', 's', 'd'], action: 'Move the cursor (Shift: 5 cells)', help: 'Arrows:move', in: ['map'] },
  { group: 'Nav map', keys: 'Enter', ids: ['return', 'enter'], action: 'Add a waypoint at the cursor', help: 'Enter:waypoint', in: ['map'] },
  { group: 'Nav map', keys: 'Backspace', ids: ['backspace'], action: 'Remove the last waypoint', help: 'Bksp:undo', in: ['map'] },
  { group: 'Nav map', keys: 'C', ids: ['c'], action: 'Clear the plan' },
  { group: 'Nav map', keys: 'Tab / Shift+Tab', ids: ['tab'], action: 'Cursor to the next / previous known place', help: 'Tab:POI', in: ['map'] },
  { group: 'Nav map', keys: '. / Home', ids: ['.', 'home'], action: 'Centre the cursor on the ship' },
  { group: 'Nav map', keys: 'E / Space', ids: ['e', 'space'], action: 'Engage: fly the plotted course', help: 'E:engage', in: ['map'] },
  { group: 'Nav map', keys: 'X', ids: ['x'], action: 'All stop', help: 'X:stop', in: ['map'] },
  { group: 'Nav map', keys: 'B', ids: ['b'], action: 'Emergency tow beacon' },
  { group: 'Nav map', keys: 'Esc / M / 1', ids: ['escape', 'm', '1'], action: 'Back to the bridge', help: 'Esc:bridge', in: ['map'] },
  { group: 'Market and refit lists', keys: 'Up / Down', ids: ['up', 'down'], action: 'Choose', help: 'Up/Dn:choose', in: ['list'] },
  { group: 'Market and refit lists', keys: 'Enter', ids: ['return', 'enter'], action: 'Install, buy or sell', help: 'Enter:install/buy/sell', in: ['list'] },
  { group: 'Market and refit lists', keys: 'Esc', ids: ['escape'], action: 'Back to the bridge', help: 'Esc:back', in: ['list'] },
  { group: 'Any game view', keys: 'Q', ids: ['q'], action: 'Open the options menu (pauses the game)', help: 'Q:menu', in: ['bridge', 'docked', 'map', 'list'] },
  { group: 'Any game view', keys: 'Ctrl+C', ids: [], action: 'Emergency exit (does not save)' },
  { group: 'Options menu', keys: 'Up / Down', action: 'Choose', help: 'Up/Dn:choose', in: ['options'] },
  { group: 'Options menu', keys: 'Enter', action: 'Select', help: 'Enter:select', in: ['options'] },
  { group: 'Options menu', keys: 'Left / Right', action: 'Toggle a setting', help: 'Left/Right:toggle', in: ['options'] },
  { group: 'Options menu', keys: 'Esc', action: 'Resume the game', help: 'Esc:resume', in: ['options'] },
  { group: 'Ship destroyed', keys: 'Enter', action: 'New captain in this universe', help: 'Enter:new captain', in: ['over'] },
  { group: 'Ship destroyed', keys: 'M', action: 'Main menu', help: 'M:main menu', in: ['over'] },
  { group: 'Ship destroyed', keys: 'Q', action: 'Quit to desktop', help: 'Q:quit', in: ['over'] },
  { group: 'Main menu and universe list', keys: 'Up / Down (W / S)', action: 'Choose', help: 'Up/Dn:choose', in: ['menu', 'universes'] },
  { group: 'Main menu and universe list', keys: 'Enter', action: 'Select / play', help: 'Enter:select', in: ['menu', 'universes'] },
  { group: 'Main menu and universe list', keys: 'D', action: 'Delete the selected universe', help: 'D:delete', in: ['universes'] },
  { group: 'Main menu and universe list', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['universes'] },
  { group: 'Main menu and universe list', keys: 'Esc / Q', action: 'Quit (from the main menu)', help: 'Esc:quit', in: ['menu'] },
  { group: 'Main menu and universe list', keys: 'Y / N', action: 'Answer a yes / no question' },
  { group: 'Name entry', keys: 'Letters, digits, space', action: `Type a name (up to 20 characters)`, help: 'Type a name', in: ['entry'] },
  { group: 'Name entry', keys: 'Backspace', action: 'Delete a character', help: 'Bksp:delete', in: ['entry'] },
  { group: 'Name entry', keys: 'Enter', action: 'Accept', help: 'Enter:accept', in: ['entry'] },
  { group: 'Name entry', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['entry'] },
  { group: 'Controls screen', keys: 'Up / Down', action: 'Scroll', help: 'Up/Dn:scroll', in: ['controls'] },
  { group: 'Controls screen', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['controls'] },
];
const helpLine = (ctx) => CONTROLS.filter((c) => c.in && c.in.includes(ctx)).map((c) => c.help).join(' ');

function controlsLines() {
  const lines = [], groups = [...new Set(CONTROLS.map((c) => c.group))];
  for (const gname of groups) {
    if (lines.length) lines.push({ text: '', style: '' });
    lines.push({ text: gname.toUpperCase(), style: S.bold + S.bcyan });
    for (const c of CONTROLS.filter((x) => x.group === gname)) lines.push({ text: `  ${c.keys.padEnd(24)}${c.action}`, style: S.white });
  }
  return lines;
}

// ------------------------------------------------------------- app & menus
// state = { screen: 'menu' | 'game', menu, game, ui, settings, dataDir, ... }
// Overlays drawn and handled above any screen: confirm (Y/N), entry (typing a name), controls.
const MAIN_ITEMS = ['Continue', 'New Universe', 'Load Universe', 'Controls', 'Quit'];
const OPTIONS = ['Resume', 'Save game', 'Autosave on dock', 'Controls', 'Save & quit to main menu', 'Save & quit to desktop', 'Quit without saving'];
const NAME_MAX = 20;

function newState(opts) {
  const state = { screen: 'menu', menu: null, game: null, ui: null, confirm: null, entry: null, controls: null,
    dataDir: opts.dataDir, seedArg: opts.seed == null ? null : opts.seed, rnd: opts.rnd, now: opts.now || (() => Date.now()),
    settings: loadSettings(opts.dataDir) };
  openMainMenu(state);
  return state;
}

function openMainMenu(state, msg = null) {
  Object.assign(state, { screen: 'menu', game: null, ui: null });
  state.menu = { page: 'main', sel: 0, universes: listUniverses(state.dataDir), listSel: 0, msg };
  if (!mainItemEnabled(state, 0)) state.menu.sel = 1;
}
const continueTarget = (state) => state.menu.universes.find((u) => u.meta && u.meta.captain);
const mainItemEnabled = (state, i) => i !== 0 || !!continueTarget(state);

function enterGame(state, game) {
  Object.assign(state, { screen: 'game', game, ui: newUI(), menu: null });
}

function doSave(state, okMsg) {
  const err = saveUniverse(state.dataDir, state.game, state.now());
  if (err) log(state.game, `Save failed: ${err}`, S.bred);
  else if (okMsg) log(state.game, okMsg, S.bgreen);
  return err;
}

// Saves the game layer asked for: always after a death, after docking if autosave is on.
function processPending(state) {
  if (state.screen !== 'game' || !state.game) return;
  const p = state.game.pending;
  if (p.deathSave) { p.deathSave = false; p.dockSave = false; doSave(state, null); }
  if (p.dockSave) { p.dockSave = false; if (state.settings.autosaveOnDock) doSave(state, 'Autosaved.'); }
}

const paused = (state) => !!(state.ui.options || state.confirm || state.entry || state.controls);
function tick(state, dt) {
  if (state.screen === 'game' && !paused(state)) update(state.game, dt);
  processPending(state);
}

function askNames(state, title, intro, steps, onDone) {
  state.entry = { title, intro, steps: steps.map(([label, value]) => ({ label, value })), step: 0, msg: null, onDone };
}

function startNewUniverse(state) {
  askNames(state, 'NEW UNIVERSE', 'Name your universe and your captain.',
    [['Universe name', randomUniverseName(state.rnd)], ['Captain name', randomCaptainName(state.rnd)]],
    ([uName, cName]) => {
      const seed = state.seedArg != null ? state.seedArg : Math.floor(state.rnd() * 1e9);
      enterGame(state, newGame(seed, uName, cName));
      doSave(state, null);
    });
}

function recruitCaptain(state, universe, intro) {
  askNames(state, 'NEW CAPTAIN', intro, [['Captain name', randomCaptainName(state.rnd)]], ([cName]) => {
    enterGame(state, newCaptainGame(universe, cName));
    doSave(state, null);
  });
}

function playUniverse(state, folder) {
  let data, game;
  try { data = readSave(state.dataDir, folder); game = gameFromSave(data, folder); } catch (e) {
    state.menu.msg = { text: `Cannot read ${folder}: ${e.message}`, style: S.bred };
    return;
  }
  if (game) {
    enterGame(state, game);
    log(game, `Welcome back, Capt. ${captainOf(game).name}.`, S.bcyan);
    return;
  }
  const universe = universeFromSave(data, folder);
  recruitCaptain(state, universe, `${universe.name} has no living captain. Who takes command?`);
}

// ------------------------------------------------------------ menu drawing
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso) {
  const d = new Date(iso), p = (n) => String(n).padStart(2, '0');
  return isNaN(d) ? '?' : `${p(d.getDate())} ${MONTHS[d.getMonth()]} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function center(scr, y, text, style) { scr.put(Math.max(0, (scr.w - text.length) >> 1), y, fit(text, scr.w), style); }
function drawBox(scr, x, y, w, h, style) {
  for (let i = 0; i < h; i++) {
    const edge = i === 0 || i === h - 1;
    scr.put(x, y + i, edge ? '+' + '-'.repeat(w - 2) + '+' : '|' + ' '.repeat(w - 2) + '|', style);
  }
}
function drawFooter(scr, ctx, msg) {
  if (msg) scr.put(1, scr.h - 2, fit(msg.text, scr.w - 2), msg.style);
  scr.put(1, scr.h - 1, fit(helpLine(ctx), scr.w - 2), S.bcyan);
}
function drawTitle(scr) {
  center(scr, 2, 'V O I D W R I G H T', S.bold + S.bcyan);
  center(scr, 3, 'an ASCII starship prototype', S.gray);
}

function drawMainMenu(scr, state) {
  const m = state.menu, x = (scr.w >> 1) - 14;
  drawTitle(scr);
  MAIN_ITEMS.forEach((item, i) => {
    const en = mainItemEnabled(state, i), sel = m.sel === i;
    let label = item;
    if (i === 0 && en) { const c = continueTarget(state).meta; label += `   (Capt. ${c.captain.name} - ${c.name})`; }
    scr.put(x, 7 + i * 2, sel ? '>' : ' ', S.bcyan);
    scr.put(x + 2, 7 + i * 2, fit(label, scr.w - x - 3), (sel ? S.inv : '') + (en ? S.bwhite : S.gray));
  });
  drawFooter(scr, 'menu', m.msg);
}

function universeRow(u) {
  if (u.error) return [`${fit(u.folder, 18)} -- unreadable --`, S.bred];
  const m = u.meta, c = m.captain;
  const who = c ? `Capt. ${c.name}` : 'no living captain';
  const stats = c ? `${c.credits}cr Hull ${c.hull}` : `${m.lost} captain${m.lost === 1 ? '' : 's'} lost`;
  return [`${fit(m.name, 18)} ${fit(who, 20)} ${fit(stats, 15)} Saved ${fmtDate(m.savedAt)}`, c ? S.white : S.gray];
}

function drawUniverseList(scr, state) {
  const m = state.menu, list = m.universes, n = list.length;
  scr.put(2, 1, 'LOAD UNIVERSE', S.bold + S.bwhite);
  if (n) scr.put(scr.w - 12, 1, `${m.listSel + 1}/${n}`.padStart(10), S.gray);
  if (!n) scr.put(4, 4, 'No universes yet. Start one with New Universe.', S.gray);
  const top0 = 3, rows = scr.h - 6;
  const top = clamp(m.listSel - (rows >> 1), 0, Math.max(0, n - rows));
  for (let r = 0; r < rows && top + r < n; r++) {
    const i = top + r, sel = i === m.listSel, [text, sty] = universeRow(list[i]);
    scr.put(1, top0 + r, sel ? '>' : ' ', S.bcyan);
    scr.put(3, top0 + r, fit(text, scr.w - 4), (sel ? S.inv : '') + sty);
  }
  drawFooter(scr, 'universes', m.msg);
}

function drawEntry(scr, state) {
  const e = state.entry, x = (scr.w >> 1) - 20;
  drawTitle(scr);
  scr.put(x, 6, e.title, S.bold + S.bwhite);
  scr.put(x, 7, fit(e.intro, scr.w - x - 1), S.gray);
  e.steps.forEach((s, i) => {
    if (i > e.step) return;
    const cur = i === e.step;
    scr.put(x, 9 + i * 2, `${s.label}:`.padEnd(15), cur ? S.bcyan : S.gray);
    scr.put(x + 15, 9 + i * 2, s.value + (cur ? '_' : ''), cur ? S.bold + S.bwhite : S.white);
  });
  drawFooter(scr, 'entry', e.msg ? { text: e.msg, style: S.byellow } : null);
}

function drawControls(scr, state) {
  const lines = controlsLines(), rows = scr.h - 4;
  const top = Math.min(state.controls.scroll, Math.max(0, lines.length - rows));
  scr.put(2, 1, 'CONTROLS', S.bold + S.bwhite);
  if (lines.length > rows) scr.put(scr.w - 20, 1, `lines ${top + 1}-${Math.min(lines.length, top + rows)}/${lines.length}`, S.gray);
  for (let r = 0; r < rows && top + r < lines.length; r++) {
    const l = lines[top + r];
    scr.put(2, 3 + r, fit(l.text, scr.w - 3), l.style);
  }
  drawFooter(scr, 'controls', null);
}

function drawOptions(scr, state) {
  const o = state.ui.options, bw = 40, bh = OPTIONS.length + 4, bx = (scr.w - bw) >> 1, by = Math.max(2, (scr.h - bh) >> 1);
  drawBox(scr, bx, by, bw, bh, S.bcyan);
  scr.put(bx + 3, by, ' OPTIONS ', S.bold + S.bcyan);
  OPTIONS.forEach((item, i) => {
    const sel = o.sel === i;
    const label = item === 'Autosave on dock' ? `${item}:  ${state.settings.autosaveOnDock ? 'ON' : 'OFF'}` : item;
    scr.put(bx + 2, by + 2 + i, sel ? '>' : ' ', S.bcyan);
    scr.put(bx + 4, by + 2 + i, fit(label, bw - 6), (sel ? S.inv : '') + S.bwhite);
  });
}

function drawConfirm(scr, state) {
  const c = state.confirm, bw = Math.min(scr.w - 4, Math.max(30, c.text.length + 6)), bx = (scr.w - bw) >> 1, by = (scr.h >> 1) - 3;
  drawBox(scr, bx, by, bw, 6, S.byellow);
  scr.put(bx + 3, by + 2, fit(c.text, bw - 6), S.bold + S.bwhite);
  scr.put(bx + 3, by + 3, 'Y: yes    N: no', S.byellow);
}

function drawGameOver(scr, state) {
  const { game } = state, cap = captainOf(game), bw = 60, bx = (scr.w - bw) >> 1, by = (scr.h >> 1) - 4;
  for (let i = 0; i < 7; i++) scr.put(bx, by + i, ' '.repeat(bw), S.inv + S.red);
  const line = (dy, t, st = S.inv + S.red) => scr.put(bx + 2, by + dy, fit(t, bw - 4), st);
  line(1, '                     SHIP DESTROYED', S.inv + S.bold + S.red);
  line(2, `Capt. ${cap.name} was lost near ${cap.death.near}.`);
  line(3, `${cap.shipName}: ${cap.final.credits}cr, ${cap.final.surveys} unsold surveys.`);
  line(4, 'The universe remembers. A new captain can take command.');
  line(5, helpLine('over'), S.inv + S.bold + S.red);
}

// -------------------------------------------------------------- game draw
function drawLogAndHelp(scr, state) {
  const { game } = state, ly = scr.h - 6;
  scr.hline(0, ly, scr.w, '-', S.gray);
  scr.put(2, ly, ' LOG ', S.gray);
  game.log.slice(-4).forEach((l, i) => scr.put(1, ly + 1 + i, fit(l.msg, scr.w - 2), l.style));
  scr.put(1, scr.h - 1, fit(helpLine(helpContext(state)), scr.w - 2), S.bcyan);
}
function helpContext(state) {
  const { game, ui } = state;
  if (ui.options) return 'options';
  if (game.over) return 'over';
  if (ui.view === 'map') return 'map';
  if (ui.mode !== 'slots') return 'list';
  return game.ship.docked ? 'docked' : 'bridge';
}

function drawGame(scr, state) {
  const { game, ui } = state;
  if (!ui.cursor) ui.cursor = { x: game.ship.x, y: game.ship.y };
  drawHud(scr, game, ui);
  const top = 2, bottom = scr.h - 7;
  if (ui.view === 'map') drawMap(scr, game, ui, top, bottom);
  else drawBridge(scr, game, ui, top, bottom);
  drawLogAndHelp(scr, state);
  if (game.over) drawGameOver(scr, state);
  if (ui.options) drawOptions(scr, state);
}

function render(state, w, h) {
  const scr = new Screen(w, h);
  if (w < 80 || h < 24) { scr.put(0, 0, `Terminal is ${w}x${h}. Please enlarge to at least 80x24.`, S.byellow); return scr; }
  if (state.controls) drawControls(scr, state);
  else if (state.entry) drawEntry(scr, state);
  else if (state.screen === 'menu') (state.menu.page === 'main' ? drawMainMenu : drawUniverseList)(scr, state);
  else drawGame(scr, state);
  if (state.confirm) drawConfirm(scr, state);
  return scr;
}

// ------------------------------------------------------------------- input
const isEnter = (n) => n === 'return' || n === 'enter';

function handleKey(state, str, key) {
  key = key || {};
  if (state.confirm) return handleConfirm(state, str, key);
  if (state.entry) return handleEntry(state, str, key);
  if (state.controls) return handleControls(state, str, key);
  if (state.screen === 'menu') return handleMenu(state, str, key);
  return handleGameKey(state, str, key);
}

function handleConfirm(state, str, key) {
  const c = state.confirm, name = key.name || str;
  if (name === 'y') { state.confirm = null; return c.onYes(); }
  if (name === 'n' || name === 'escape') { state.confirm = null; return c.onNo ? c.onNo() : undefined; }
}

function handleEntry(state, str, key) {
  const e = state.entry, step = e.steps[e.step], name = key.name || str;
  if (name === 'escape') {
    e.msg = null;
    if (e.step > 0) { e.step--; return; }
    state.entry = null;
    return;
  }
  if (isEnter(name)) {
    const v = step.value.trim();
    if (!v) { e.msg = 'A name cannot be empty.'; return; }
    step.value = v; e.msg = null;
    if (e.step < e.steps.length - 1) { e.step++; return; }
    state.entry = null;
    return e.onDone(e.steps.map((s) => s.value));
  }
  if (name === 'backspace') { step.value = step.value.slice(0, -1); e.msg = null; return; }
  if (typeof str === 'string' && str.length === 1 && str >= ' ' && str <= '~' && !key.ctrl && !key.meta) {
    if (step.value.length < NAME_MAX) { step.value += str; e.msg = null; } else e.msg = `Names are at most ${NAME_MAX} characters.`;
  }
}

function handleControls(state, str, key) {
  const name = key.name || str;
  if (name === 'escape' || isEnter(name)) state.controls = null;
  else if (name === 'up' || name === 'w') state.controls.scroll = Math.max(0, state.controls.scroll - 1);
  // 20 rows of list fit the minimum 80x24 terminal; taller terminals show more.
  else if (name === 'down' || name === 's') state.controls.scroll = Math.min(Math.max(0, controlsLines().length - 20), state.controls.scroll + 1);
}

function handleMenu(state, str, key) {
  const m = state.menu, name = key.name || str;
  if (m.page === 'main') {
    const move = (d) => { let i = m.sel; do i = (i + d + MAIN_ITEMS.length) % MAIN_ITEMS.length; while (!mainItemEnabled(state, i)); m.sel = i; };
    if (name === 'up' || name === 'w') return move(-1);
    if (name === 'down' || name === 's') return move(1);
    if (name === 'escape' || name === 'q') return 'quit';
    if (!isEnter(name)) return;
    m.msg = null;
    switch (MAIN_ITEMS[m.sel]) {
      case 'Continue': return playUniverse(state, continueTarget(state).folder);
      case 'New Universe': return startNewUniverse(state);
      case 'Load Universe': m.universes = listUniverses(state.dataDir); m.page = 'list'; m.listSel = 0; return;
      case 'Controls': state.controls = { scroll: 0 }; return;
      case 'Quit': return 'quit';
    }
    return;
  }
  // universe list
  const list = m.universes;
  if (name === 'escape') { openMainMenu(state); return; }
  if (!list.length) return;
  if (name === 'up' || name === 'w') { m.listSel = Math.max(0, m.listSel - 1); return; }
  if (name === 'down' || name === 's') { m.listSel = Math.min(list.length - 1, m.listSel + 1); return; }
  const u = list[m.listSel];
  if (name === 'd') {
    state.confirm = {
      text: `Delete ${u.meta ? u.meta.name : u.folder} and all its history?`,
      onYes: () => {
        const err = deleteUniverse(state.dataDir, u.folder);
        m.universes = listUniverses(state.dataDir);
        m.listSel = Math.min(m.listSel, Math.max(0, m.universes.length - 1));
        m.msg = err ? { text: `Delete failed: ${err}`, style: S.bred } : { text: `Deleted ${u.meta ? u.meta.name : u.folder}.`, style: S.gray };
      },
    };
    return;
  }
  if (isEnter(name)) {
    if (u.error) { m.msg = { text: `Cannot read ${u.folder}: ${u.error}`, style: S.bred }; return; }
    return playUniverse(state, u.folder);
  }
}

function handleOptions(state, str, key) {
  const { ui, game } = state, o = ui.options, name = key.name || str;
  if (name === 'escape') { ui.options = null; return; }
  if (name === 'up' || name === 'w') { o.sel = (o.sel + OPTIONS.length - 1) % OPTIONS.length; return; }
  if (name === 'down' || name === 's') { o.sel = (o.sel + 1) % OPTIONS.length; return; }
  const item = OPTIONS[o.sel];
  if (item === 'Autosave on dock' && (isEnter(name) || name === 'left' || name === 'right')) {
    state.settings.autosaveOnDock = !state.settings.autosaveOnDock;
    const err = saveSettings(state.dataDir, state.settings);
    if (err) log(game, `Could not store settings: ${err}`, S.bred);
    else log(game, `Autosave on dock ${state.settings.autosaveOnDock ? 'ON' : 'OFF'}.`, S.white);
    return;
  }
  if (!isEnter(name)) return;
  switch (item) {
    case 'Resume': ui.options = null; return;
    case 'Save game': doSave(state, 'Game saved.'); return;
    case 'Controls': state.controls = { scroll: 0 }; return;
    case 'Save & quit to main menu':
      if (!doSave(state, null)) openMainMenu(state, { text: `Saved ${game.universe.name}.`, style: S.bgreen });
      return;
    case 'Save & quit to desktop':
      if (!doSave(state, null)) return 'quit';
      return;
    case 'Quit without saving':
      state.confirm = { text: 'Lose progress since the last save?', onYes: () => 'quit' };
      return;
  }
}

function handleGameKey(state, str, key) {
  const { game, ui } = state, ship = game.ship;
  const name = key.name || str;
  if (ui.options) return handleOptions(state, str, key);
  if (game.over) {
    if (isEnter(name)) return recruitCaptain(state, game.universe, `The ${captainOf(game).shipName} is lost. Who takes command next?`);
    if (name === 'm') return openMainMenu(state);
    if (name === 'q') return 'quit';
    return;
  }
  if (name === 'q') { ui.options = { sel: 0 }; return; }

  if (ui.view === 'map') {
    const step = key.shift ? 5 : 1;
    const mv = { up: [0, -1], w: [0, -1], down: [0, 1], s: [0, 1], left: [-1, 0], a: [-1, 0], right: [1, 0], d: [1, 0] }[name];
    if (mv) { ui.cursor.x = clamp(ui.cursor.x + mv[0] * step, 0, MW - 1); ui.cursor.y = clamp(ui.cursor.y + mv[1] * step, 0, MH - 1); return; }
    switch (name) {
      case 'return': case 'enter': {
        const err = addWaypoint(game, ui.cursor.x, ui.cursor.y);
        if (err) log(game, err, S.bred);
        else log(game, `Waypoint ${ship.plan.length} set at ${ui.cursor.x},${ui.cursor.y}.`, S.byellow);
        return;
      }
      case 'backspace': if (ship.plan.pop()) log(game, 'Removed last waypoint.', S.gray); return;
      case 'c': ship.plan = []; log(game, 'Plan cleared.', S.gray); return;
      case 'e': case 'space': engage(game); return;
      case 'x': allStop(game); return;
      case '.': case 'home': ui.cursor = { x: ship.x, y: ship.y }; return;
      case 'tab': {
        const list = [...game.g.pois.values()].filter((p) => p.type !== T.STAR && game.g.known[idx(p.x, p.y)] && !(p.x === ship.x && p.y === ship.y))
          .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y));
        if (!list.length) return;
        ui.tabIdx = (ui.tabIdx + (key.shift ? -1 : 1) + list.length) % list.length;
        ui.cursor = { x: list[ui.tabIdx].x, y: list[ui.tabIdx].y };
        return;
      }
      case 'escape': case 'm': case '1': ui.view = 'bridge'; return;
      case 'b': emergencyTow(game); return;
    }
    return;
  }

  // bridge
  if (ui.mode === 'swap' || ui.mode === 'shop') {
    const slot = SLOTS[ui.slotSel];
    const n = ui.mode === 'swap' ? swapOptions(ship, slot).length : shopRows(ship).length;
    if (name === 'escape') { ui.mode = 'slots'; return; }
    if (name === 'up') { ui.listSel = Math.max(0, ui.listSel - 1); return; }
    if (name === 'down') { ui.listSel = Math.min(Math.max(0, n - 1), ui.listSel + 1); return; }
    if (isEnter(name)) {
      if (ui.mode === 'swap') {
        const opts = swapOptions(ship, slot);
        if (opts.length) install(game, slot, opts[ui.listSel]);
        ui.mode = 'slots';
      } else {
        const r = shopRows(ship)[ui.listSel];
        if (r) r.kind === 'buy' ? buy(game, r.i) : sell(game, r.i);
        ui.listSel = Math.min(ui.listSel, Math.max(0, shopRows(ship).length - 1));
      }
    }
    return;
  }
  const slot = SLOTS[ui.slotSel];
  switch (name) {
    case 'escape': ui.options = { sel: 0 }; return;
    case 'up': ui.slotSel = (ui.slotSel + SLOTS.length - 1) % SLOTS.length; return;
    case 'down': ui.slotSel = (ui.slotSel + 1) % SLOTS.length; return;
    case 'return': case 'enter':
      if (ship.course) return log(game, 'Cannot refit modules in flight. All stop (X) first.', S.byellow);
      ui.mode = 'swap'; ui.listSel = 0; return;
    case 'p': {
      const m = ship.slots[slot];
      if (!m) return;
      if (slot === 'reactor') return log(game, 'Shutting down the reactor would kill the ship.', S.byellow);
      m.on = !m.on;
      const st = shipStats(ship);
      log(game, `${CATALOG[m.id].name} ${m.on ? 'online' : 'offline'}. Power ${st.powerUse}/${st.powerOut}.`, st.powerOk ? S.white : S.bred);
      return;
    }
    case 'u': upgrade(game, slot); return;
    case 's':
      if (!ship.docked) return log(game, 'The market is only open while docked.', S.byellow);
      ui.mode = 'shop'; ui.listSel = 0; return;
    case 'f': refuel(game); return;
    case 'r': repair(game); return;
    case 'd': {
      if (ship.docked) { log(game, `Undocked from ${ship.docked.name}.`, S.gray); ship.docked = null; return; }
      const p = poiAt(game, ship.x, ship.y);
      if (p && p.type === T.STATION && !ship.course) dock(game, p);
      else log(game, 'No station here to dock with.', S.byellow);
      return;
    }
    case 'm': case '2': case 'tab':
      ui.view = 'map';
      if (!ship.plan.length) ui.cursor = { x: ship.x, y: ship.y };
      ui.tabIdx = -1;
      return;
    case 'x': allStop(game); return;
    case 'b': emergencyTow(game); return;
  }
}

// -------------------------------------------------------------------- main
function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) return selftest();
  if (!process.stdin.isTTY) { console.error('Run this in an interactive terminal.'); process.exit(1); }
  const si = args.indexOf('--seed'), di = args.indexOf('--data-dir');
  const seed = si >= 0 ? Number(args[si + 1]) : null;
  if (si >= 0 && !Number.isInteger(seed)) { console.error('--seed needs a whole number.'); process.exit(1); }
  if (di >= 0 && !args[di + 1]) { console.error('--data-dir needs a folder path.'); process.exit(1); }
  const state = newState({ dataDir: di >= 0 ? path.resolve(args[di + 1]) : defaultDataDir(), seed,
    rnd: mulberry32(Math.floor(Math.random() * 4294967296)) });
  const out = process.stdout;

  const cleanup = () => { out.write(E + '0m' + E + '?25h' + E + '?1049l'); try { process.stdin.setRawMode(false); } catch (_) {} };
  process.on('exit', cleanup);
  out.write(E + '?1049h' + E + '?25l' + E + '2J');
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();

  const draw = () => out.write(render(state, out.columns || 80, out.rows || 24).toAnsi());
  process.stdin.on('keypress', (str, key) => {
    key = key || {};
    if (key.ctrl && key.name === 'c') process.exit(0); // emergency exit: does not save
    const r = handleKey(state, str, key);
    processPending(state);
    if (r === 'quit') process.exit(0);
    draw();
  });
  out.on('resize', () => out.write(E + '2J'));
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    tick(state, Math.min(0.2, (now - last) / 1000));
    last = now;
    draw();
  }, 50);
}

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
    assert(snapshot(defaultDataDir()) === realBefore, 'self-test did not touch the real save folder');
    ok = true;
  } catch (e) {
    console.error('FAIL: ' + e.message);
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

  const far = game.g.stations.slice().sort((a, b) => Math.hypot(b.x - ship.x, b.y - ship.y) - Math.hypot(a.x - ship.x, a.y - ship.y))[0];
  assert(addWaypoint(game, far.x, far.y) !== null, 'basic nav rejects a leg beyond its range');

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
  assert(s.entry && s.entry.steps.length === 2, 'New Universe asks for a universe and a captain name');
  clear(s); press(s, 'return');
  assert(s.entry && s.entry.step === 0 && s.entry.msg, 'an empty name cannot be accepted');
  type(s, 'X'.repeat(25));
  assert(s.entry.steps[0].value.length === NAME_MAX, `names stop at ${NAME_MAX} characters`);
  press(s, 'escape');
  assert(!s.entry && s.screen === 'menu', 'Esc leaves name entry');
  press(s, 'return'); clear(s); type(s, 'Kazetor Sector'); press(s, 'return');
  screens.push(['name entry', plain(s), 'Captain name']);
  clear(s); type(s, 'Mara Voss'); press(s, 'return');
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
  assert(pl.surveyed && pl.surveyed.by === game.captainId && ship.surveys === 1, 'first survey is credited to the captain');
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
  assert(wreck && wreck.x === rock.x && wreck.y === rock.y && wreck.shipName === rex.shipName && wreck.modules.length > 0, 'a wreck is stored where the ship died');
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
  assert(npl.surveyed.by === rex.id && ng.ship.surveys === 0, 'a planet surveyed by the dead captain stays surveyed and pays nothing');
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
    map: [['Nav map', 'Any game view'], (k) => { k.ui.view = 'map'; k.ui.cursor = { x: k.game.ship.x + 2, y: k.game.ship.y }; }],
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
  const long = ['bridge', 'docked', 'map', 'list', 'options', 'over', 'menu', 'universes', 'entry', 'controls'].filter((cx) => helpLine(cx).length > 78);
  assert(!long.length, 'every help line fits in 80 columns' + (long.length ? ': ' + long.join(' ') : ''));
}

main();
