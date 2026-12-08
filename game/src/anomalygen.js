'use strict';
// Anomaly generation (VS-003 Part 3): every star system hides a seeded set of anomalies -
// wrecks, derelicts, distress beacons, alien structures - each with its reward rolled at
// generation time, so it is fixed per universe. genSystem never changes (SYSTEM_GEN_VERSION
// stays 2); anomalies are generated separately (ANOMALY_GEN_VERSION) and stored beside the
// system. Seeded and pure: the same galaxy seed and system id always give the same anomalies.
const { mulberry32, clamp } = require('./util');
const { CATALOG, buyPrice } = require('./catalog');
const { RESOURCES } = require('./resources');
const { inb, idx, nearStar } = require('./galaxy');
const { systemSeed } = require('./galaxygen');

// 1 = VS-003 Part 3: the first anomaly generator. Bump when the output changes.
const ANOMALY_GEN_VERSION = 1;

// Base station prices (stations.js comes later in the module order, so they are repeated here);
// rewards count Shift Fuel and charts at these, materials at floor(value / 2) and modules at
// buyPrice x 0.4, all against a budget of 60 + 90 x danger cr.
const FUEL_PRICE = 30, CHARTS_PRICE = 100;
const budget = (danger) => 60 + 90 * danger;

// Random module rewards never hand out a Shift Drive: only the 8% drive rule does that.
const MODULE_IDS = Object.keys(CATALOG).filter((id) => id !== 'shift_drive');
// Anomaly-only resources are never a sector's "richest material" for a resource anomaly.
const ANOMALY_ONLY = ['salvage', 'alien_artifacts'];
// Sectors that get one extra anomaly on top of the seeded count (maximum 4).
const BONUS_SECTORS = ['Ancient Ruins', 'Dead Zone', 'Uncharted', 'Pirate Territory'];

const byId = (id) => CATEGORIES.find((c) => c.id === id);

// The nine categories: names to pick one of, danger offset, faintness, the sector classes that
// triple its weight, and what its reward mostly holds. give entries: modules (count, levels),
// material (id, count), data (share of the budget, counted as cr), fuel (count), charts (chance)
// or richest (3-8 units of the sector's richest special/rare material).
const CATEGORIES = [
  { id: 'wreckage', names: ['Drifting freighter hulk', 'Shattered patrol cutter'], offset: 0, faint: 2,
    bonus: ['Pirate Territory', 'Military'],
    give: [{ kind: 'modules', min: 0, max: 2, levels: [1, 2] }, { kind: 'material', id: 'salvage', min: 1, max: 3 }] },
  { id: 'combat', names: ['Pirate hideout', 'Running battle', 'Hostile picket'], offset: 2, faint: 0,
    bonus: ['Pirate Territory'],
    give: [{ kind: 'material', id: 'salvage', min: 1, max: 2 }, { kind: 'modules', min: 0, max: 1, levels: [2, 2] }] },
  { id: 'alien', names: ['Alien monolith', 'Unknown structure'], offset: 1, faint: 4,
    bonus: ['Ancient Ruins', 'Uncharted'], drive: true,
    give: [{ kind: 'material', id: 'alien_artifacts', min: 1, max: 2 }, { kind: 'data', frac: [0.1, 0.4] }] },
  { id: 'scientific', names: ['Energy signature', 'Spatial distortion'], offset: 0, faint: 2,
    bonus: ['Nebula'],
    give: [{ kind: 'data', frac: [0.5, 0.9] }, { kind: 'charts', chance: 0.25 }] },
  { id: 'resource', names: ['Rich asteroid cluster', 'Crystal formation'], offset: 0, faint: 2,
    bonus: ['Mining', 'Resource-Rich'],
    give: [{ kind: 'richest' }] },
  { id: 'distress', names: ['Distress beacon', 'Stranded courier'], offset: -1, faint: 0,
    bonus: ['Standard', 'Agricultural'],
    give: [{ kind: 'fuel', min: 1, max: 3 }] },
  { id: 'derelict', names: ['Abandoned station', 'Derelict research station'], offset: 1, faint: 0,
    bonus: ['Dead Zone', 'Industrial'], drive: true,
    give: [{ kind: 'modules', min: 1, max: 2, levels: [1, 2] }, { kind: 'material', id: 'salvage', min: 1, max: 2 }, { kind: 'fuel', min: 0, max: 1 }] },
  { id: 'environmental', names: ['Radiation pocket', 'Gravitational shear'], offset: 1, faint: 2,
    bonus: ['Nebula', 'Dead Zone'],
    give: [{ kind: 'data', frac: [0.2, 0.5] }, { kind: 'material', id: 'exotic_gases', min: 1, max: 3 }] },
  { id: 'historical', names: ['Lost colony ruins', 'Ancient battlefield'], offset: 0, faint: 4,
    bonus: ['Ancient Ruins'], drive: true,
    give: [{ kind: 'material', id: 'alien_artifacts', min: 1, max: 1 }, { kind: 'charts', chance: 0.35 }] },
];

// Offsets 2-4 cells from a body, precomputed once (hypot in [2, 4]).
const OFFSETS = [];
for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
  const d = Math.hypot(dx, dy);
  if (d >= 2 && d <= 4) OFFSETS.push([dx, dy]);
}

// Cells already holding a star, planet, moon, station or (later) another anomaly.
function occupied(system) {
  const taken = new Set();
  for (const s of system.stars) taken.add(idx(s.x, s.y));
  for (const b of system.bodies) if (b.kind !== 'belt') taken.add(idx(b.x, b.y));
  for (const stn of system.stations) taken.add(idx(stn.x, stn.y));
  return taken;
}

// The sector's richest special or rare material by its deposit multiplier; ties break seeded.
function richestMaterial(sector, rnd) {
  const pool = Object.keys(RESOURCES).filter((id) => !ANOMALY_ONLY.includes(id) && RESOURCES[id].tier !== 'basic');
  let best = -1, tied = [];
  for (const id of pool) {
    const m = sector.profile[id] || 1;
    if (m > best) { best = m; tied = [id]; } else if (m === best) tied.push(id);
  }
  return tied[Math.floor(rnd() * tied.length)];
}

// Roll the reward within its budget: the category's components first (shrinking or skipping what
// does not fit), the rest in credits (x1.5 for combat in an unlawful system), and the 8% Shift
// Drive rule for alien, derelict and historical anomalies of danger 2+ outside the start system.
function rollReward(rnd, ri, cat, danger, sector, crBudget, isStart, unlawful) {
  const reward = { credits: 0, data: 0, shiftFuel: 0, materials: {}, modules: [], charts: false };
  let spent = 0;
  const fitMat = (id, n) => {
    const unit = Math.floor(RESOURCES[id].value / 2);
    n = Math.min(n, Math.floor((crBudget - spent) / unit));
    if (n > 0) { reward.materials[id] = (reward.materials[id] || 0) + n; spent += unit * n; }
  };
  for (const g of cat.give) {
    if (g.kind === 'modules') {
      for (let i = ri(g.min, g.max); i > 0; i--) {
        const id = MODULE_IDS[ri(0, MODULE_IDS.length - 1)], level = g.levels[ri(0, g.levels.length - 1)];
        const cost = Math.round(buyPrice({ id, level }) * 0.4);
        if (spent + cost <= crBudget) { reward.modules.push({ id, level }); spent += cost; }
      }
    } else if (g.kind === 'material') fitMat(g.id, ri(g.min, g.max));
    else if (g.kind === 'data') { const n = Math.round(crBudget * (g.frac[0] + rnd() * (g.frac[1] - g.frac[0]))); reward.data += n; spent += n; }
    else if (g.kind === 'fuel') {
      const n = Math.min(ri(g.min, g.max), Math.floor((crBudget - spent) / FUEL_PRICE));
      if (n > 0) { reward.shiftFuel += n; spent += n * FUEL_PRICE; }
    } else if (g.kind === 'charts') {
      if (rnd() < g.chance && crBudget - spent >= CHARTS_PRICE) { reward.charts = true; spent += CHARTS_PRICE; }
    } else if (g.kind === 'richest') fitMat(richestMaterial(sector, rnd), ri(3, 8));
  }
  if (cat.drive && !isStart && danger >= 2 && rnd() < 0.08) reward.modules.push({ id: 'shift_drive', level: danger >= 4 ? 2 : 1 });
  let credits = crBudget - spent;
  if (cat.id === 'combat' && unlawful) credits = Math.round(credits * 1.5);
  reward.credits = credits;
  return reward;
}

// One seeded count of anomalies for the system: 0: 25%, 1: 40%, 2: 25%, 3: 10%, plus one in
// bonus sectors (Ancient Ruins, Dead Zone, Uncharted, Pirate Territory), maximum 4.
function rollCount(rnd, sector) {
  const r = rnd();
  let count = r < 0.25 ? 0 : r < 0.65 ? 1 : r < 0.9 ? 2 : 3;
  if (BONUS_SECTORS.includes(sector.classification)) count = Math.min(4, count + 1);
  return count;
}

// Pick a category by weight: 1 each, x3 where the sector's class or secondary is a bonus class.
function pickCategory(rnd, sector) {
  const weight = (c) => (c.bonus.includes(sector.classification) ? 3 : 1) * (sector.secondary && c.bonus.includes(sector.secondary) ? 3 : 1);
  let r = rnd() * CATEGORIES.reduce((s, c) => s + weight(c), 0);
  for (const c of CATEGORIES) { r -= weight(c); if (r < 0) return c; }
  return CATEGORIES[CATEGORIES.length - 1];
}

// Find a free cell: 2-4 cells from a random body (nearId that body) or, 25% of the time, an
// empty orbit-track cell (nearId null). The cell must be inside the grid, free, and clear of
// stars by 3 cells. Up to 20 tries; null means the anomaly is skipped.
function placeAnomaly(rnd, ri, pick, system, taken) {
  for (let t = 0; t < 20; t++) {
    let x, y, nearId = null;
    if (rnd() < 0.25) {
      const band = pick(system.bands), a = rnd() * 2 * Math.PI;
      x = Math.round(band.cx + band.rx * Math.cos(a));
      y = Math.round(band.cy + band.ry * Math.sin(a));
    } else {
      const body = pick(system.bodies), [dx, dy] = pick(OFFSETS);
      x = body.x + dx; y = body.y + dy; nearId = body.id;
    }
    if (inb(x, y) && !taken.has(idx(x, y)) && !nearStar(system, x, y, 3)) return { x, y, nearId };
  }
  return null;
}

// The anomalies of one system, generated from the galaxy seed and the system id alone. The
// start system gets its teaching anomaly first (a genuine distress or a wreckage, danger <= 1,
// worth 100-250cr, no Shift Drive), counting toward the total. Never mutates the system.
function genAnomalies(system, sector, galaxySeed, isStart) {
  const rnd = mulberry32(systemSeed(galaxySeed, system.id, 7));
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[ri(0, arr.length - 1)];
  const taken = occupied(system);
  const unlawful = !system.owner || system.state === 'hostile';
  const count = Math.max(isStart ? 1 : 0, rollCount(rnd, sector));
  const out = [];
  const makeOne = (teaching) => {
    const cat = teaching ? (rnd() < 0.5 ? byId('distress') : byId('wreckage')) : pickCategory(rnd, sector);
    const danger = teaching ? ri(0, 1) : clamp(sector.danger + cat.offset + ri(-1, 1), 0, 5);
    const trap = !teaching && cat.id === 'distress' && rnd() < (sector.classification === 'Pirate Territory' ? 0.6 : 0.3);
    const spot = placeAnomaly(rnd, ri, pick, system, taken);
    if (!spot) return null;
    const id = `${system.id}.A${out.length + 1}`;
    const reward = rollReward(rnd, ri, cat, danger, sector, teaching ? ri(100, 250) : budget(danger), isStart, unlawful);
    return { id, name: pick(cat.names), category: cat.id, x: spot.x, y: spot.y, nearId: spot.nearId, danger,
      faintness: cat.faint, seed: systemSeed(galaxySeed, id, 0), trap, reward, resolved: null };
  };
  for (let i = 0; i < count; i++) {
    const a = makeOne(isStart && out.length === 0);
    if (!a) continue;
    taken.add(idx(a.x, a.y));
    out.push(a);
  }
  return out;
}

// Sensor detection: the system's anomalies within sensor range of (x, y) that the captain has
// not detected yet. Range shrinks by the anomaly's faintness (minimum 1), same distance test
// as charting. known may be undefined (a Part 2 save without knowledge.anomalies).
function detectAnomalies(system, x, y, r, known) {
  const out = [];
  for (const a of system.anomalies || []) {
    if (known && known[a.id]) continue;
    const range = Math.max(1, r - a.faintness), dx = a.x - x, dy = a.y - y;
    if (dx * dx + dy * dy <= range * range + 1) out.push(a);
  }
  return out;
}

// The wreckage anomaly a dead captain leaves behind: the ship's modules plus its cargo as
// modules, and half its credits. Its seed derives from the system seed, so it is stable.
function wreckAnomaly(system, wreck, n) {
  const id = `${system.id}.A${n}`;
  const modules = [...wreck.modules, ...wreck.cargo].map((m) => ({ id: m.id, level: m.level }));
  return { id, name: `Wreck of the ${wreck.shipName}`, category: 'wreckage', x: wreck.x, y: wreck.y, nearId: null,
    danger: 1, faintness: 2, seed: systemSeed(system.seed, id, 0), trap: false,
    reward: { credits: Math.floor(wreck.credits / 2), data: 0, shiftFuel: 0, materials: {}, modules, charts: false },
    resolved: null };
}

module.exports = { ANOMALY_GEN_VERSION, CATEGORIES, genAnomalies, wreckAnomaly, detectAnomalies };