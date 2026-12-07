'use strict';
// The galaxy skeleton: a grid of sectors with density, classification, resource profile, danger
// and faction territory, and in each sector a grid of star-system positions with ownership.
// Systems here are skeletons; world.js generates their orbits and bodies when first needed.
// Seeded and pure: the same seed and size always give the same galaxy.
const { mulberry32 } = require('./util');
const { randomName } = require('./galaxy');

const GALAXY_GEN_VERSION = 2;
const SECTOR_GRID = { w: 5, h: 5 }; // system positions per sector
// Every sector fills 50-70% of its positions with systems; the more dangerous, the emptier,
// so crossing dangerous space takes longer jumps and more Shift Fuel.
const FILL_MIN = 0.5, FILL_MAX = 0.7, FILL_PER_DANGER = 0.04;
const GALAXY_SIZES = [
  { label: 'Small 5 x 5', w: 5, h: 5 },
  { label: 'Medium 10 x 10', w: 10, h: 10 },
  { label: 'Large 15 x 15', w: 15, h: 15 },
];
const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// A stable 32-bit number from a string, to mix ids into seeds.
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const systemSeed = (seed, id, attempt) => (Math.imul(seed ^ hashStr(id), 2654435761) + attempt * 0x9e3779b1) >>> 0;

// weight = chance to be picked for an ordinary sector (0 = only assigned by a rule).
// profile = deposit multipliers; belt / nebula / odd / maxStations shape its systems.
const SECTOR_CLASSES = {
  Standard: { weight: 4, profile: {}, danger: 1 },
  Industrial: { weight: 2, profile: { common_metals: 1.4, rare_metals: 1.5, radioactives: 1.3 }, danger: 1, refinery: 0.6 },
  Mining: { weight: 2, profile: { common_metals: 1.3, basic_minerals: 1.3, rare_metals: 1.6, exotic_minerals: 1.6 }, belt: 0.3, danger: 1, refinery: 0.6 },
  Agricultural: { weight: 1.5, profile: { organics: 1.6, bio_compounds: 1.8, water_ice: 1.3 }, danger: 0 },
  Nebula: { weight: 1.2, profile: { exotic_gases: 1.8, common_gases: 1.3, shift_gas: 1.5 }, nebula: 0.8, danger: 2 },
  'Resource-Rich': { weight: 1, profile: { rare_metals: 1.6, exotic_minerals: 1.6, crystals: 1.6, exotic_gases: 1.6, rare_fuel: 2, shift_gas: 1.5 }, danger: 2 },
  'Ancient Ruins': { weight: 0.5, profile: { ancient_tech: 2.5, crystals: 1.5 }, odd: 0.12, danger: 3 },
  Frontier: { weight: 0, profile: {}, maxStations: 1, danger: 2 },
  Uncharted: { weight: 0, profile: { exotic_minerals: 1.3 }, maxStations: 1, danger: 3 },
  'Dead Zone': { weight: 0, profile: { common_metals: 0.6, basic_minerals: 0.6, organics: 0.4 }, maxStations: 0, danger: 3 },
  Military: { weight: 0, profile: { radioactives: 1.5, rare_metals: 1.2 }, danger: 1, refinery: 0.6 },
  'Pirate Territory': { weight: 0, profile: {}, danger: 4 },
};
const SECONDARY = ['Frontier', 'Nebula', 'Ancient Ruins', 'Resource-Rich', 'Mining'];

// lean = slots their stations stock more of; drives = stations may sell Shift Drives.
const FACTION_TYPES = [
  { cls: 'Interstellar Government', names: ['Hegemony', 'Republic', 'Commonwealth'], gov: 'Parliamentary republic', economy: 'trade', lean: ['nav', 'sensors'], drives: true, lawful: true, attitude: [10, 40] },
  { cls: 'Corporate Conglomerate', names: ['Combine', 'Consortium', 'Holdings'], gov: 'Board of directors', economy: 'industry', lean: ['engine', 'nav'], drives: true, lawful: true, attitude: [0, 30] },
  { cls: 'Military Alliance', names: ['Pact', 'Alliance', 'Command'], gov: 'Military council', economy: 'arms', lean: ['shield', 'reactor'], drives: true, lawful: true, attitude: [-10, 20] },
  { cls: 'Pirate Syndicate', names: ['Syndicate', 'Brotherhood', 'Raiders'], gov: 'Strongest captain rules', economy: 'raiding', lean: ['engine', 'shield'], drives: false, lawful: false, attitude: [-80, -40] },
  { cls: 'Independent Colonies', names: ['Free Worlds', 'Colonies', 'League'], gov: 'Colonial assembly', economy: 'agriculture', lean: ['utility', 'engine'], drives: false, lawful: true, attitude: [10, 50] },
  { cls: 'Religious Order', names: ['Covenant', 'Order', 'Choir'], gov: 'Theocracy', economy: 'pilgrimage', lean: ['sensors', 'shield'], drives: false, lawful: true, attitude: [-20, 20] },
  { cls: 'Scientific Collective', names: ['Institute', 'Collective', 'Academy'], gov: 'Technocracy', economy: 'research', lean: ['sensors', 'nav'], drives: true, lawful: true, attitude: [0, 40] },
  { cls: 'Alien Civilisation', names: ['Concord', 'Hive', 'Ascendancy'], gov: 'Unknown', economy: 'unknown', lean: ['reactor', 'sensors'], drives: false, lawful: true, attitude: [-30, 10] },
  { cls: 'Mercenary Organisation', names: ['Company', 'Legion', 'Blades'], gov: 'Contract council', economy: 'contracts', lean: ['shield', 'engine'], drives: false, lawful: true, attitude: [-20, 20] },
];
const INTERESTS = ['rare_metals', 'exotic_minerals', 'crystals', 'bio_compounds', 'radioactives', 'exotic_gases', 'ancient_tech', 'rare_fuel', 'organics'];
const SECTOR_SUFFIX = ['Reach', 'Expanse', 'Drift', 'Marches', 'Verge', 'Deep', 'Hollow', 'Span'];

const sectorId = (x, y) => `${COLS[x]}${y + 1}`;
const posId = (gx, gy) => `${'ABCDE'[gx]}${gy + 1}`;

// Profile of a sector = its primary class's multipliers times its secondary's.
function sectorProfile(sec) {
  const p = { ...SECTOR_CLASSES[sec.classification].profile };
  if (sec.secondary) for (const [k, v] of Object.entries(SECTOR_CLASSES[sec.secondary].profile)) p[k] = Math.round((p[k] || 1) * v * 100) / 100;
  return p;
}

// How a sector's class shapes its systems' generation (options for genSystem).
function systemOptions(sec) {
  const a = SECTOR_CLASSES[sec.classification], b = sec.secondary ? SECTOR_CLASSES[sec.secondary] : {};
  const pick = (k) => (a[k] !== undefined ? a[k] : b[k]);
  return { profile: sec.profile, belt: pick('belt'), nebula: pick('nebula'), odd: pick('odd'), maxStations: pick('maxStations') };
}

function genGalaxy(seed, size = GALAXY_SIZES[0]) {
  const rnd = mulberry32((seed ^ 0x9a1a) >>> 0);
  const rf = (a, b) => a + rnd() * (b - a);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[ri(0, arr.length - 1)];
  const weighted = (pairs) => {
    let r = rnd() * pairs.reduce((s, p) => s + p[1], 0);
    for (const p of pairs) { r -= p[1]; if (r < 0) return p[0]; }
    return pairs[pairs.length - 1][0];
  };
  const { w, h } = size;
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? sectors[y * w + x] : null);
  const nb4 = (s) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(s.x + dx, s.y + dy)).filter(Boolean);

  // 1. Density: noise plus a pull towards the core, smoothed once.
  const cx = (w - 1) / 2, cy = (h - 1) / 2, maxD = Math.hypot(cx, cy) || 1;
  const raw = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.push(0.55 * rnd() + 0.45 * (1 - Math.hypot(x - cx, y - cy) / maxD));
  const sectors = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) { sum += raw[yy * w + xx] * (dx || dy ? 1 : 2); n += dx || dy ? 1 : 2; }
      }
      sectors.push({ id: sectorId(x, y), x, y, name: `${randomName(rnd)} ${pick(SECTOR_SUFFIX)}`, density: Math.round((sum / n) * 100) / 100,
        classification: 'Standard', secondary: null, profile: {}, danger: 0, owner: null, state: 'unclaimed', contestedBy: null, systems: [] });
    }
  }

  // 2. Classification from density and position.
  const ordinary = Object.entries(SECTOR_CLASSES).filter(([, c]) => c.weight > 0).map(([k, c]) => [k, c.weight]);
  for (const s of sectors) {
    const edge = s.x === 0 || s.y === 0 || s.x === w - 1 || s.y === h - 1;
    if (s.density < 0.3) s.classification = 'Dead Zone';
    else if (edge && s.density < 0.5) s.classification = rnd() < 0.3 ? 'Uncharted' : 'Frontier';
    else s.classification = weighted(ordinary);
    if (rnd() < 0.3) { const sec = pick(SECONDARY); if (sec !== s.classification) s.secondary = sec; }
  }

  // 3. Factions: types, then homes spread apart, then territory by flood fill.
  const nFactions = Math.min(FACTION_TYPES.length, w * h <= 25 ? ri(4, 6) : w * h <= 100 ? ri(6, 8) : ri(8, 9));
  const types = [FACTION_TYPES[0], FACTION_TYPES[3]]; // always a government and a pirate syndicate
  const rest = FACTION_TYPES.filter((t) => !types.includes(t));
  while (types.length < nFactions) types.push(rest.splice(ri(0, rest.length - 1), 1)[0]);
  const letters = new Set(), factions = [];
  types.forEach((t, i) => {
    let base = randomName(rnd);
    for (let k = 0; k < 20 && letters.has(base[0]); k++) base = randomName(rnd);
    const letter = letters.has(base[0]) ? [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !letters.has(c)) : base[0];
    letters.add(letter);
    const strength = i === 0 ? ri(7, 10) : t.lawful ? ri(3, 9) : ri(3, 6);
    factions.push({ id: `f${i + 1}`, name: `${base} ${pick(t.names)}`, letter, classification: t.cls, government: t.gov, economy: t.economy,
      strength, military: Math.max(1, Math.min(10, strength + ri(-2, 2))), interests: [pick(INTERESTS), pick(INTERESTS)].filter((v, j, a) => a.indexOf(v) === j),
      attitude: ri(t.attitude[0], t.attitude[1]), lawful: t.lawful, lean: t.lean, drives: t.drives, home: null, relations: {} });
  });
  for (const a of factions) for (const b of factions) {
    if (a === b || a.relations[b.id] !== undefined) continue;
    const v = !a.lawful || !b.lawful ? ri(-90, -40) : ri(-50, 60);
    a.relations[b.id] = v; b.relations[a.id] = v;
  }
  const claimable = sectors.filter((s) => s.classification !== 'Dead Zone');
  for (const f of factions) {
    const pool = claimable.filter((s) => !s.owner && (f.lawful ? true : s.classification === 'Frontier' || s.classification === 'Uncharted' || s.x === 0 || s.y === 0 || s.x === w - 1 || s.y === h - 1));
    const homes = factions.filter((o) => o.home).map((o) => sectors.find((s) => s.id === o.home));
    let home = null;
    for (let t = 0; t < 60 && !home; t++) {
      const c = pick(pool.length ? pool : claimable.filter((s) => !s.owner));
      if (c && homes.every((hs) => Math.max(Math.abs(hs.x - c.x), Math.abs(hs.y - c.y)) >= (t < 40 ? 2 : 1))) home = c;
    }
    if (!home) continue;
    f.home = home.id;
    home.owner = f.id;
    home.state = 'controlled';
  }
  const totalStrength = factions.reduce((s, f) => s + (f.lawful ? f.strength : f.strength / 2), 0);
  const budget = Object.fromEntries(factions.map((f) => [f.id, Math.max(1, Math.round((claimable.length * 0.75 * (f.lawful ? f.strength : f.strength / 2)) / totalStrength))]));
  const owned = (f) => sectors.filter((s) => s.owner === f.id);
  for (let round = 0, grew = true; round < 400 && grew; round++) {
    grew = false;
    for (const f of factions.filter((ff) => ff.home).sort((a, b) => b.strength - a.strength)) {
      const mine = owned(f);
      if (mine.length >= budget[f.id]) continue;
      const frontier = [...new Set(mine.flatMap(nb4))].filter((s) => !s.owner && s.classification !== 'Dead Zone');
      if (!frontier.length) continue;
      const s = pick(frontier);
      s.owner = f.id;
      s.state = 'controlled';
      grew = true;
    }
  }
  // Borders between factions may be contested by the neighbour.
  for (const s of sectors) {
    if (!s.owner) continue;
    const rivals = nb4(s).filter((n) => n.owner && n.owner !== s.owner);
    if (rivals.length && rnd() < 0.35) { s.state = 'contested'; s.contestedBy = pick(rivals).owner; }
  }
  for (const f of factions) {
    if (!f.lawful) for (const s of owned(f)) { if (s.classification !== 'Standard' && s.classification !== 'Pirate Territory') s.secondary = s.secondary || s.classification; s.classification = 'Pirate Territory'; }
    if (f.classification === 'Military Alliance' && f.home) sectors.find((s) => s.id === f.home).classification = 'Military';
  }

  // 4. The start: the most central sector held by a friendly lawful faction, made Standard.
  const friendly = (s) => { const f = factions.find((ff) => ff.id === s.owner); return f && f.lawful && f.attitude >= 0 && s.state === 'controlled'; };
  const byCentre = (a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy);
  let start = sectors.filter(friendly).sort(byCentre)[0];
  if (!start) { // cannot normally happen (the government always has a home); make one
    start = sectors.slice().sort(byCentre)[0];
    start.owner = factions[0].id;
    start.state = 'controlled';
  }
  Object.assign(start, { classification: 'Standard', secondary: null, contestedBy: null });

  // 5. Danger, profiles, and system skeletons with ownership.
  for (const s of sectors) {
    const f = factions.find((ff) => ff.id === s.owner);
    s.danger = Math.max(0, Math.min(5, SECTOR_CLASSES[s.classification].danger + (s.state === 'contested' ? 1 : 0) + (f && !f.lawful ? 1 : 0)));
    if (s === start) s.danger = Math.min(s.danger, 1);
    s.profile = sectorProfile(s);
    const cells = SECTOR_GRID.w * SECTOR_GRID.h;
    const want = Math.max(Math.ceil(cells * FILL_MIN), Math.min(Math.floor(cells * FILL_MAX), Math.round(cells * (FILL_MAX - FILL_PER_DANGER * s.danger)) + ri(-1, 1)));
    const free = [];
    for (let gy = 0; gy < SECTOR_GRID.h; gy++) for (let gx = 0; gx < SECTOR_GRID.w; gx++) free.push([gx, gy]);
    if (s === start) free.splice(free.findIndex(([gx, gy]) => gx === 2 && gy === 2), 1); // C3 is kept for the start system
    const spots = s === start ? [[2, 2]] : [];
    while (spots.length < want && free.length) spots.push(free.splice(ri(0, free.length - 1), 1)[0]);
    for (const [gx, gy] of spots) {
      const id = `${s.id}.${posId(gx, gy)}`;
      const sys = { id, gx, gy, name: randomName(rnd), seed: systemSeed(seed, id, 0), owner: s.owner, state: 'controlled', contestedBy: null, generated: false };
      const r = rnd();
      if (s.classification === 'Pirate Territory') { if (r < 0.3) Object.assign(sys, { owner: null, state: 'unclaimed' }); else sys.state = 'hostile'; }
      else if (!s.owner) Object.assign(sys, r < 0.6 ? { state: 'unclaimed' } : r < 0.8 ? { state: 'neutral' } : { state: 'abandoned' });
      else if (s.state === 'contested') { if (r < 0.3) sys.owner = s.contestedBy; else if (r < 0.5) Object.assign(sys, { state: 'contested', contestedBy: s.contestedBy }); }
      else if (r < 0.1) Object.assign(sys, { owner: null, state: 'neutral' });
      else if (r < 0.15) Object.assign(sys, { owner: null, state: 'abandoned' });
      else if (r < 0.2) Object.assign(sys, { owner: null, state: 'unclaimed' });
      if (sys.state !== 'hostile' && sys.owner && !factions.find((ff) => ff.id === sys.owner).lawful) sys.state = 'hostile';
      s.systems.push(sys);
    }
  }
  const startSys = start.systems[0];
  Object.assign(startSys, { owner: start.owner, state: 'controlled', contestedBy: null });

  return { id: `galaxy-${seed >>> 0}`, name: `${randomName(rnd)} ${pick(['Spiral', 'Cloud', 'Wheel', 'Cluster'])}`, seed, generator: `galaxy-v${GALAXY_GEN_VERSION}`,
    size: { w, h }, sectorGrid: { ...SECTOR_GRID }, sectors, factions, start: { sectorId: start.id, systemId: startSys.id, stationId: null } };
}

module.exports = { GALAXY_SIZES, SECTOR_CLASSES, hashStr, systemSeed, systemOptions, genGalaxy };
