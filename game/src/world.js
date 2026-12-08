'use strict';
// The world: the galaxy skeleton (galaxygen.js) plus fully generated star systems, and the
// flight grid built from one system. A system is generated the first time it is needed
// (ensureSystem), then stored in the save and never regenerated. Stations are outfitted
// from their sector and owner when their system is generated.
const { mulberry32, S } = require('./util');
const { CATALOG } = require('./catalog');
const { RESOURCES } = require('./resources');
const { MW, MH, T, inb, idx } = require('./galaxy');
const { genSystem, startReady, beltCell } = require('./systemgen');
const { SECTOR_CLASSES, hashStr, systemSeed, systemOptions, genGalaxy } = require('./galaxygen');
const { genAnomalies, wreckAnomaly, ANOMALY_GEN_VERSION } = require('./anomalygen');

const findSector = (galaxy, id) => galaxy.sectors.find((s) => s.id === id.split('.')[0]) || null;
const findFaction = (galaxy, id) => galaxy.factions.find((f) => f.id === id) || null;

// Position on the galaxy-wide grid of system positions (Shift distances are measured on it).
function globalPos(galaxy, sys) {
  const sec = findSector(galaxy, sys.id);
  return { x: sec.x * galaxy.sectorGrid.w + sys.gx, y: sec.y * galaxy.sectorGrid.h + sys.gy };
}

// Services, prices and stock from the system's owner and sector. Seeded by the system id.
function outfitStations(galaxy, sec, sys, isStart) {
  const rnd = mulberry32((hashStr(sys.id) ^ galaxy.seed ^ 0x57a7) >>> 0);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const owner = sys.owner ? findFaction(galaxy, sys.owner) : null;
  const refineryChance = SECTOR_CLASSES[sec.classification].refinery || 0.1;
  sys.stations.forEach((stn, i) => {
    const abandoned = sys.state === 'abandoned';
    stn.owner = sys.owner;
    stn.abandoned = abandoned;
    stn.priceMult = Math.round((sys.state === 'hostile' ? 1.5 : 1) * (1 + 0.05 * sec.danger) * 100) / 100;
    stn.refinery = !abandoned && (isStart ? i === 0 : rnd() < refineryChance);
    stn.materials = {};
    if (abandoned) { stn.shop = []; return; }
    if ((sec.profile.exotic_gases || 1) >= 1.5) stn.materials.exotic_gases = 10;
    else if (rnd() < 0.2) stn.materials.exotic_gases = 10;
    for (const mid of Object.keys(stn.materials)) stn.materials[mid] = Math.max(stn.materials[mid], RESOURCES[mid].value); // a station never sells a material below its resource value
    if (owner) {
      const lean = Object.keys(CATALOG).filter((k) => owner.lean.includes(CATALOG[k].slot));
      stn.shop.push({ id: lean[ri(0, lean.length - 1)], level: ri(1, 2) });
    }
    const sellsDrive = isStart ? i === Math.min(1, sys.stations.length - 1) : owner && owner.drives && rnd() < 0.4;
    if (sellsDrive) stn.shop.unshift({ id: 'shift_drive', level: isStart ? 1 : ri(1, 2) });
  });
}

// The galaxy for a new universe. The start system is generated at once and re-rolled
// (attempt 0, 1, 2...) until its guarantees hold, so every seed gets a viable start.
function genWorld(seed, size) {
  const galaxy = genGalaxy(seed, size);
  const sec = findSector(galaxy, galaxy.start.systemId), skel = sec.systems[0];
  let sys = null, attempt = 0;
  for (; !sys || !startReady(sys); attempt++) {
    if (attempt > 500) throw new Error('no viable start system');
    sys = genSystem(systemSeed(seed, skel.id, attempt), skel.id, skel.name, { ...systemOptions(sec), start: true });
  }
  Object.assign(skel, sys, { seed: skel.seed, attempt: attempt - 1, generated: true });
  outfitStations(galaxy, sec, skel, true);
  galaxy.start.stationId = skel.start;
  return galaxy;
}

// The stored system, generated now if nobody has needed it before. Systems stored before
// VS-003 Part 3 (or the start system from genWorld) gain their anomalies on first use, exactly
// as a fresh generation would; this system's unconverted wrecks become Wreckage anomalies.
function ensureSystem(galaxy, id, wrecks) {
  const sec = findSector(galaxy, id), skel = sec && sec.systems.find((s) => s.id === id);
  if (!skel) return null;
  if (!skel.generated) {
    Object.assign(skel, genSystem(skel.seed, skel.id, skel.name, systemOptions(sec)), { seed: skel.seed, generated: true });
    outfitStations(galaxy, sec, skel, false);
  }
  if (!skel.anomalies) {
    skel.anomalies = genAnomalies(skel, sec, galaxy.seed, skel.id === galaxy.start.systemId);
    skel.anomalyGen = ANOMALY_GEN_VERSION;
  }
  convertWrecks(skel, wrecks);
  return skel;
}

// A wreck without an anomalyId (saved before Part 3) becomes a Wreckage anomaly of its system.
function convertWrecks(sys, wrecks) {
  if (!wrecks) return;
  for (const w of wrecks) if (w.systemId === sys.id && !w.anomalyId) {
    const a = wreckAnomaly(sys, w, sys.anomalies.length + 1);
    w.anomalyId = a.id;
    sys.anomalies.push(a);
  }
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

module.exports = { genWorld, ensureSystem, findSystem, findSector, findFaction, globalPos, buildGrid, baseCharts };
