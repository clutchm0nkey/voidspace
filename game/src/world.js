'use strict';
// The world hierarchy (galaxy -> sectors -> systems) and the flight grid built from one system.
// genWorld runs once per universe; the generated systems are then stored in the save and never
// regenerated. buildGrid turns a stored system into the tiles the ship flies over.
const { mulberry32, S } = require('./util');
const { MW, MH, T, inb, idx, randomName } = require('./galaxy');
const { SYSTEM_GEN_VERSION, genSystem, startReady, beltCell } = require('./systemgen');

const WORLD_GEN = `systems-v${SYSTEM_GEN_VERSION}`;

// A stable 32-bit number from a string, to mix system ids into seeds.
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const systemSeed = (seed, id, attempt) => (Math.imul(seed ^ hashStr(id), 2654435761) + attempt * 0x9e3779b1) >>> 0;

// Part 1: a 1 x 1 galaxy holding one sector and one system, the start. The start system is
// re-rolled (attempt 0, 1, 2...) until its guarantees hold, so every seed gets a viable start.
function genWorld(seed) {
  const rnd = mulberry32((seed ^ 0x5eed) >>> 0);
  const sectorName = `${randomName(rnd)} Sector`, systemName = randomName(rnd);
  const sectorId = 'A1', systemId = `${sectorId}.C3`;
  let system = null;
  for (let attempt = 0; !system || !startReady(system); attempt++) {
    if (attempt > 500) throw new Error('no viable start system');
    system = genSystem(systemSeed(seed, systemId, attempt), systemId, systemName, { start: true });
  }
  system.gx = 0; system.gy = 0;
  return { generator: WORLD_GEN, size: { w: 1, h: 1 },
    sectors: [{ id: sectorId, x: 0, y: 0, name: sectorName, classification: 'Standard', systems: [system] }],
    start: { sectorId, systemId, stationId: system.start } };
}

function findSystem(galaxy, id) {
  for (const sec of galaxy.sectors) for (const sys of sec.systems) if (sys.id === id) return sys;
  return null;
}

// How each star type looks on the map (shape never relies on colour alone: all stars are '*').
const STAR_STYLE = { O: S.bold + S.bblue, B: S.bold + S.bblue, A: S.bold + S.bwhite, F: S.bold + S.bwhite, G: S.bold + S.byellow,
  K: S.bold + S.yellow, M: S.bold + S.bred, D: S.bold + S.white, N: S.bold + S.bcyan };

// Cells along an ellipse, sampled finely enough that the track has no holes.
function ellipseCells(b) {
  const out = new Set(), steps = Math.ceil(8 * (b.rx + b.ry));
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * 2 * Math.PI;
    const x = Math.round(b.cx + b.rx * Math.cos(a)), y = Math.round(b.cy + b.ry * Math.sin(a));
    if (inb(x, y)) out.add(idx(x, y));
  }
  return out;
}

// g = everything the flight code needs: tiles, the captain's charts (known), points of interest.
// Station and body objects are the stored world objects, so changes (shop stock) persist.
function buildGrid(system) {
  const n = MW * MH;
  const g = { system, tiles: new Uint8Array(n), known: new Uint8Array(n), track: new Uint8Array(n), beltOf: new Int16Array(n).fill(-1),
    pois: new Map(), stars: [], stations: [], bodies: new Map(), start: null };
  for (const neb of system.nebulae) {
    const r = mulberry32(neb.seed);
    let x = neb.x, y = neb.y;
    for (let k = 0; k < neb.size; k++) {
      if (inb(x, y)) g.tiles[idx(x, y)] = T.NEBULA;
      x = Math.max(0, Math.min(MW - 1, x + Math.floor(r() * 3) - 1));
      y = Math.max(0, Math.min(MH - 1, y + Math.floor(r() * 3) - 1));
    }
  }
  system.bands.forEach((b, bi) => {
    for (const i of ellipseCells(b)) { g.track[i] = bi + 1; if (g.tiles[i] === T.SPACE) g.tiles[i] = T.ORBIT; }
  });
  system.bodies.filter((b) => b.kind === 'belt').forEach((belt, k) => {
    for (let y = Math.max(0, belt.cy - belt.ry - 2); y <= Math.min(MH - 1, belt.cy + belt.ry + 2); y++) {
      for (let x = Math.max(0, belt.cx - belt.rx - 3); x <= Math.min(MW - 1, belt.cx + belt.rx + 3); x++) {
        if (beltCell(belt, x, y)) { g.tiles[idx(x, y)] = T.ASTEROID; g.beltOf[idx(x, y)] = k; }
      }
    }
    g.bodies.set(belt.id, belt);
  });
  const place = (type, obj, poi) => {
    const i = idx(obj.x, obj.y);
    g.tiles[i] = type;
    g.pois.set(i, poi);
    return poi;
  };
  for (const s of system.stars) {
    const p = place(T.STAR, s, { type: T.STAR, x: s.x, y: s.y, id: s.id, name: s.designation, star: s, st: STAR_STYLE[s.type] });
    g.stars.push(p);
    g.known[idx(s.x, s.y)] = 1; // stars are visible from anywhere in the system
  }
  for (const b of system.bodies) {
    if (b.kind === 'belt') continue;
    const type = b.kind === 'moon' ? T.MOON : T.PLANET;
    place(type, b, { type, x: b.x, y: b.y, id: b.id, name: b.designation, body: b, ch: b.class === 'Gas Giant' ? 'O' : undefined });
    g.bodies.set(b.id, b);
  }
  for (const stn of system.stations) {
    // The station object itself is the point of interest, so buying from its shop changes the world.
    stn.type = T.STATION;
    place(T.STATION, stn, stn);
    g.stations.push(stn);
    g.known[idx(stn.x, stn.y)] = 1; // stations are on the charts
  }
  g.start = g.stations.find((s) => s.id === system.start) || g.stations[0] || null;
  return g;
}

// Charts every captain starts with in a system: stars, stations and the orbit tracks.
function baseCharts(g) {
  const k = new Uint8Array(MW * MH);
  for (let i = 0; i < k.length; i++) if (g.tiles[i] === T.ORBIT || g.tiles[i] === T.STAR || g.tiles[i] === T.STATION) k[i] = 1;
  return k;
}

module.exports = { genWorld, findSystem, buildGrid, baseCharts };
