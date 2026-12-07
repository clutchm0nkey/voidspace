#!/usr/bin/env node
'use strict';
/*
 * VOIDWRIGHT - ASCII starship prototype
 *
 *   node starship.js              play (random galaxy)
 *   node starship.js --seed 42    play a specific galaxy
 *   node starship.js --selftest   headless simulation check
 *
 * You never steer directly. Open the NAV MAP, plot waypoints, engage,
 * and the ship flies the route itself. Modules decide how well it does that.
 * Needs a terminal of at least 80x24. No dependencies.
 */
const readline = require('readline');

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

function genGalaxy(seed) {
  const rnd = mulberry32(seed);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[ri(0, arr.length - 1)];
  const name = () => { let n = ''; for (let i = ri(2, 3); i > 0; i--) n += pick(SYL); return n[0].toUpperCase() + n.slice(1); };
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
function newGame(seed) {
  const g = genGalaxy(seed);
  const ship = {
    x: g.start.x, y: g.start.y, hull: 100, maxHull: 100, fuel: 70, credits: 400, surveys: 0,
    slots: { engine: mod('ion_drive'), reactor: mod('fission'), nav: mod('nav_basic'), sensors: mod('sensor_array'), shield: null, utility: mod('fuel_scoop') },
    cargo: [mod('fusion_thruster'), mod('deflector')],
    plan: [],        // waypoints being plotted on the map
    course: null,    // { waypoints, route } the ship is flying
    progress: 0,
    docked: g.start,
  };
  const game = { seed, g, ship, log: [], time: 0, over: false, flags: {} };
  reveal(game);
  log(game, `Welcome aboard, Captain. Docked at ${g.start.name}.`, S.bcyan);
  log(game, 'Press M to open the nav map, plot waypoints with ENTER, then E to engage.', S.white);
  return game;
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
    if (ship.hull <= 0) {
      game.over = true;
      ship.course = null;
      log(game, 'Hull breach. The ship is lost.', S.bred);
      return;
    }
  }
  const p = poiAt(game, ship.x, ship.y);
  if (p && p.type === T.PLANET && !p.surveyed) {
    p.surveyed = true;
    ship.surveys++;
    log(game, `Surveyed ${p.name}. Sell survey data at any station.`, S.bgreen);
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

// --------------------------------------------------------------------- UI
function newUI() {
  return { view: 'bridge', mode: 'slots', slotSel: 0, listSel: 0, cursor: null, tabIdx: -1, quitArm: false, msg: null };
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

function drawLogAndHelp(scr, game, ui) {
  const ly = scr.h - 6;
  scr.hline(0, ly, scr.w, '-', S.gray);
  scr.put(2, ly, ' LOG ', S.gray);
  const recent = game.log.slice(-4);
  recent.forEach((l, i) => scr.put(1, ly + 1 + i, fit(l.msg, scr.w - 2), l.style));
  let help;
  if (ui.quitArm) help = 'Press Q again to quit, any other key to stay.';
  else if (game.over) help = 'R: new galaxy   Q: quit';
  else if (ui.view === 'map') help = 'Arrows/WASD move (shift x5) Enter:waypoint Bksp:undo Tab:POI E:engage X:stop Esc:bridge';
  else if (ui.mode === 'swap') help = 'Up/Down: choose   Enter: install   Esc: cancel';
  else if (ui.mode === 'shop') help = 'Up/Down: choose   Enter: buy/sell   Esc: back';
  else if (game.ship.docked) help = 'Up/Dn Enter:refit P:pwr U:upgrade S:shop F:fuel R:repair D:undock M:map Q:quit';
  else help = 'Up/Dn:select Enter:refit P:power M:nav map X:all stop D:dock B:beacon Q:quit';
  scr.put(1, scr.h - 1, fit(help, scr.w - 2), S.bcyan);
}

function render(state, w, h) {
  const scr = new Screen(w, h);
  if (w < 80 || h < 24) { scr.put(0, 0, `Terminal is ${w}x${h}. Please enlarge to at least 80x24.`, S.byellow); return scr; }
  const { game, ui } = state;
  if (!ui.cursor) ui.cursor = { x: game.ship.x, y: game.ship.y };
  drawHud(scr, game, ui);
  const top = 2, bottom = h - 7;
  if (ui.view === 'map') drawMap(scr, game, ui, top, bottom);
  else drawBridge(scr, game, ui, top, bottom);
  drawLogAndHelp(scr, game, ui);
  if (game.over) {
    const bw = 40, bx = (w - bw) >> 1, by = (h >> 1) - 3;
    for (let i = 0; i < 5; i++) scr.put(bx, by + i, ' '.repeat(bw), S.inv + S.red);
    scr.put(bx + 12, by + 1, 'SHIP DESTROYED', S.inv + S.bold + S.red);
    scr.put(bx + 7, by + 3, 'R: new galaxy     Q: quit', S.inv + S.red);
  }
  return scr;
}

// ------------------------------------------------------------------- input
function handleKey(state, str, key) {
  const { game, ui } = state, ship = game.ship;
  const name = key.name || str;
  if (ui.quitArm) { ui.quitArm = false; if (name === 'q') return 'quit'; return; }
  if (name === 'q') { ui.quitArm = true; return; }
  if (game.over) { if (name === 'r') return 'restart'; return; }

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
    if (name === 'return' || name === 'enter') {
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
  const si = args.indexOf('--seed');
  const seed = si >= 0 ? Number(args[si + 1]) : Math.floor(Math.random() * 1e9);
  const state = { game: newGame(seed), ui: newUI() };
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
    if (key.ctrl && key.name === 'c') process.exit(0);
    const r = handleKey(state, str, key);
    if (r === 'quit') process.exit(0);
    if (r === 'restart') { state.game = newGame(Math.floor(Math.random() * 1e9)); state.ui = newUI(); }
    draw();
  });
  out.on('resize', () => out.write(E + '2J'));
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    update(state.game, Math.min(0.2, (now - last) / 1000));
    last = now;
    draw();
  }, 50);
}

// Headless check: plot a course to the nearest station, fly it, refit, render both views.
function selftest() {
  const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } console.log('ok   ' + m); };
  const state = { game: newGame(12345), ui: newUI() };
  const { game } = state, ship = game.ship;
  const target = game.g.stations.filter((s) => s !== game.g.start)
    .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];

  // basic nav should refuse an over-long leg
  const far = game.g.stations.slice().sort((a, b) => Math.hypot(b.x - ship.x, b.y - ship.y) - Math.hypot(a.x - ship.x, a.y - ship.y))[0];
  assert(addWaypoint(game, far.x, far.y) !== null, 'basic nav rejects a leg beyond its range');

  // refit with a Tactical Navigator so we can reach the target in legs
  ship.cargo.push(mod('nav_tactical', 3));
  install(game, 'nav', ship.cargo.length - 1);
  assert(ship.slots.nav.id === 'nav_tactical' && ship.cargo.some((c) => c.id === 'nav_basic'), 'swap module moves old one to cargo');
  const st = shipStats(ship);
  const path = astar(game.g, ship.x, ship.y, target.x, target.y, st.smart);
  let prev = { x: ship.x, y: ship.y };
  for (let i = 0; i < path.length; i++) {
    const [x, y] = path[i];
    const isLast = i === path.length - 1;
    if (isLast || Math.hypot(path[i + 1][0] - prev.x, path[i + 1][1] - prev.y) > st.range) {
      const err = addWaypoint(game, x, y);
      assert(err === null, `waypoint ${ship.plan.length} at ${x},${y}`);
      prev = { x, y };
    }
  }
  ship.fuel = 1000; // keep the test about navigation, not economy
  ship.slots.utility = mod('aux_tank', 3);
  ship.fuel = shipStats(ship).fuelCap;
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

  // power management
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

  // drive a fresh game purely through key presses
  const ks = { game: newGame(777), ui: newUI() };
  const press = (name, extra = {}) => { handleKey(ks, name, { name, ...extra }); render(ks, 80, 24); };
  render(ks, 80, 24);
  press('s'); assert(ks.ui.mode === 'shop', 'S opens the market while docked'); press('escape');
  press('down'); press('down'); press('down'); press('down'); // SHIELD slot
  press('return'); assert(ks.ui.mode === 'swap', 'ENTER opens the refit list');
  press('return'); assert(ks.game.ship.slots.shield && ks.game.ship.slots.shield.id === 'deflector', 'deflector fitted via keys');
  press('m'); assert(ks.ui.view === 'map', 'M opens the nav map');
  press('d', { shift: true }); press('d', { shift: true }); press('s');
  press('return'); assert(ks.game.ship.plan.length === 1, 'ENTER adds a waypoint at the cursor');
  press('e'); assert(ks.game.ship.course, 'E engages');
  let kt = 0;
  while (ks.game.ship.course && kt < 60) { update(ks.game, 0.05); kt += 0.05; }
  assert(!ks.game.ship.course, `key-plotted course flown in ${kt.toFixed(1)}s`);
  press('q'); assert(ks.ui.quitArm, 'Q asks for confirmation');
  press('escape'); assert(!ks.ui.quitArm, 'other key cancels quit');
  console.log('\n--- MAP (mid-flight, 100x30) ---\n' + mid);
  console.log('\n--- BRIDGE (80x24) ---\n' + bridge);
  console.log('\nSELFTEST OK');
}

main();
