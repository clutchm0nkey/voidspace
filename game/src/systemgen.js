'use strict';
// Star systems as data: stars, ordered orbit bands, planets, moons, rings, belts and stations,
// with formal designations and characteristics driven by orbit zone. Seeded and pure: the
// same seed and SYSTEM_GEN_VERSION always give the same system.
const { mulberry32 } = require('./util');
const { CATALOG } = require('./catalog');
const { MW, MH, ROMAN, inb, randomName } = require('./galaxy');
const { rollDeposits } = require('./resources');

// 2 = VS-003 Part 2: shift gas deposits, sector-driven options.
const SYSTEM_GEN_VERSION = 2;
const CX = MW >> 1, CY = MH >> 1;
const MOON_LETTERS = 'abcdefgh';

// weight = how common; lum = luminosity relative to the Sun; young = short-lived type.
const STAR_TYPES = [
  { type: 'O', name: 'blue giant', weight: 1, lum: 30, temp: 32000, size: 'giant', young: true },
  { type: 'B', name: 'blue-white star', weight: 2, lum: 8, temp: 15000, size: 'large', young: true },
  { type: 'A', name: 'white star', weight: 4, lum: 3, temp: 8500, size: 'large' },
  { type: 'F', name: 'yellow-white star', weight: 8, lum: 1.8, temp: 6500, size: 'medium' },
  { type: 'G', name: 'yellow dwarf', weight: 12, lum: 1, temp: 5700, size: 'medium' },
  { type: 'K', name: 'orange dwarf', weight: 16, lum: 0.4, temp: 4500, size: 'small' },
  { type: 'M', name: 'red dwarf', weight: 22, lum: 0.06, temp: 3200, size: 'small' },
  { type: 'D', name: 'white dwarf', weight: 2, lum: 0.01, temp: 9000, size: 'tiny' },
  { type: 'N', name: 'neutron star', weight: 0.5, lum: 0.001, temp: 600000, size: 'tiny' },
];

// Which planet classes each zone favours (class, weight). Gas giants only from band 3 outwards.
const ZONE_CLASSES = {
  inner: [['Volcanic', 3], ['Barren', 3], ['Desert', 2], ['Toxic', 2], ['Terrestrial', 1]],
  habitable: [['Terrestrial', 3], ['Oceanic', 2], ['Habitable', 2], ['Desert', 1], ['Toxic', 1]],
  outer: [['Gas Giant', 4], ['Ice', 3], ['Barren', 2]],
};
const MOON_CLASSES = { inner: [['Barren', 3], ['Volcanic', 1]], habitable: [['Barren', 3], ['Ice', 1]], outer: [['Ice', 3], ['Barren', 2]] };

// heat = temperature shift (greenhouse, tidal heat); survey = credits for the first survey.
const CLASS_INFO = {
  Terrestrial: { sizes: ['small', 'medium', 'large'], atmosphere: 'nitrogen, carbon dioxide', hazards: [], moons: [0, 2], heat: 0, survey: 70 },
  Desert: { sizes: ['small', 'medium'], atmosphere: 'thin carbon dioxide', hazards: ['dust storms'], moons: [0, 1], heat: 10, survey: 60 },
  Oceanic: { sizes: ['medium', 'large'], atmosphere: 'nitrogen, water vapour', hazards: ['superstorms'], moons: [0, 2], heat: 0, survey: 90 },
  Ice: { sizes: ['tiny', 'small', 'medium'], atmosphere: 'thin nitrogen', hazards: ['extreme cold'], moons: [0, 1], heat: -20, survey: 50 },
  Volcanic: { sizes: ['small', 'medium'], atmosphere: 'sulphur dioxide', hazards: ['eruptions'], moons: [0, 1], heat: 150, survey: 60 },
  'Gas Giant': { sizes: ['giant'], atmosphere: 'hydrogen, helium', hazards: ['crushing pressure', 'radiation belts'], moons: [1, 4], heat: 0, survey: 90 },
  Toxic: { sizes: ['small', 'medium', 'large'], atmosphere: 'dense, corrosive', hazards: ['corrosive air'], moons: [0, 1], heat: 90, survey: 60 },
  Barren: { sizes: ['tiny', 'small'], atmosphere: 'none', hazards: [], moons: [0, 1], heat: 0, survey: 40 },
  Habitable: { sizes: ['medium', 'large'], atmosphere: 'nitrogen, oxygen', hazards: [], moons: [0, 2], heat: 0, survey: 120 },
  Artificial: { sizes: ['small', 'medium'], atmosphere: 'none (sealed structures)', hazards: ['automated defences'], moons: [0, 0], heat: 0, survey: 150 },
  Exotic: { sizes: ['small', 'medium', 'large'], atmosphere: 'unknown composition', hazards: ['spatial distortion'], moons: [0, 1], heat: 0, survey: 150 },
};
const GRAVITY = { tiny: 0.2, small: 0.5, medium: 1.0, large: 1.6, giant: 2.5 };
const MOON_SURVEY = 40, BELT_SURVEY = 50;

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const bandAu = (k) => r2(0.3 * Math.pow(1.5, k));
// Inner / habitable / outer, from distance and the luminosity the band orbits.
function zoneOf(au, lum) {
  const s = Math.sqrt(lum);
  return au < 0.9 * s ? 'inner' : au <= 1.6 * s ? 'habitable' : 'outer';
}
const tempC = (au, lum) => Math.round(278 * Math.pow(lum, 0.25) / Math.sqrt(au)) - 273;

// Normalised position of (x, y) on a band: radius in band units and angle 0..2pi.
function polar(b, x, y) {
  const nx = (x - b.cx) / b.rx, ny = (y - b.cy) / b.ry;
  const a = Math.atan2(ny, nx);
  return { r: Math.sqrt(nx * nx + ny * ny) * b.ry, a: a < 0 ? a + 2 * Math.PI : a };
}
// A belt is a ring about 1.6 rows thick, broken by gaps that ships can pass through.
function beltCell(belt, x, y, ignoreGaps = false) {
  const p = polar(belt, x, y);
  if (Math.abs(p.r - belt.ry) > 0.8) return false;
  return ignoreGaps || !belt.gaps.some(([a0, a1]) => p.a >= a0 && p.a <= a1);
}
const onEllipse = (b, a) => [Math.round(b.cx + b.rx * Math.cos(a)), Math.round(b.cy + b.ry * Math.sin(a))];

// opts: start (start-system rules), profile (deposit multipliers), and the sector's shaping
// chances: belt, nebula, odd (artificial / exotic worlds), maxStations. Options only move
// thresholds; they never add random draws, so a Standard system matches the defaults.
function genSystem(seed, id, name, opts = {}) {
  const beltChance = opts.belt ?? 0.14, nebulaChance = opts.nebula ?? 0.15, oddChance = opts.odd ?? 0.02;
  const rnd = mulberry32(seed >>> 0);
  const rf = (a, b) => a + rnd() * (b - a);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[ri(0, arr.length - 1)];
  const weighted = (pairs) => {
    let r = rnd() * pairs.reduce((s, p) => s + p[1], 0);
    for (const p of pairs) { r -= p[1]; if (r < 0) return p[0]; }
    return pairs[pairs.length - 1][0];
  };
  const sys = { id, name, seed, version: SYSTEM_GEN_VERSION, groups: [], stars: [], bands: [], bodies: [], stations: [], nebulae: [], start: null };

  // 1. Stellar configuration: a primary group at the centre, maybe a distant companion group.
  const roll = rnd();
  const layout = roll < 0.6 ? ['A'] : roll < 0.75 ? ['AB'] : roll < 0.9 ? ['A', 'B'] : roll < 0.98 ? ['AB', 'C'] : ['AB', 'CD'];
  layout.forEach((letters, gi) => {
    const group = { id: `${id}/${letters}`, letters, designation: `${name} ${letters}`, companion: gi === 1, close: letters.length === 2,
      stars: [], x: CX, y: CY, lum: 0, orbit: null };
    [...letters].forEach((letter, li) => {
      const t = weighted(STAR_TYPES.map((s) => [s, s.weight]));
      const star = { id: `${id}/${letter}`, letter, designation: `${name} ${letter}`, type: t.type, typeName: t.name, size: t.size,
        tempK: Math.round(t.temp * rf(0.9, 1.1)), luminosity: r2(Math.max(0.001, t.lum * rf(0.7, 1.3))),
        ageGyr: r1(t.young ? rf(0.01, 0.5) : rf(0.5, 12)), stability: rnd() < 0.8 ? 'stable' : pick(['variable', 'flaring']),
        role: li > 0 ? `close companion of ${name} ${letters[0]}` : gi === 0 ? 'primary' : 'distant companion', group: group.id, x: 0, y: 0 };
      group.stars.push(star.id);
      group.lum += star.luminosity;
      sys.stars.push(star);
    });
    sys.groups.push(group);
  });
  const primary = sys.groups[0], comp = sys.groups[1] || null;
  const placeGroupStars = (g) => g.stars.forEach((sid, i) => {
    const s = sys.stars.find((st) => st.id === sid);
    s.x = g.x + (g.close ? (i === 0 ? -g.closeGap : g.closeGap) : 0);
    s.y = g.y;
  });
  primary.closeGap = 2;
  placeGroupStars(primary);

  // 2. Orbit bands around the primary group, inner to outer.
  const maxRy = comp ? 17 : 27, minRy = primary.close ? 5 : 3;
  const nBands = comp ? ri(4, 6) : ri(4, 10);
  for (let k = 0; k < nBands; k++) {
    const ry = Math.round(minRy + (k * (maxRy - minRy)) / (nBands - 1));
    const au = bandAu(k);
    sys.bands.push({ group: primary.id, index: k, cx: CX, cy: CY, ry, rx: ry * 2, au, zone: zoneOf(au, primary.lum), content: 'empty', bodyId: null });
  }
  // 3. Distant companion on its own wide orbit, with up to two small orbits of its own.
  if (comp) {
    comp.orbit = { cx: CX, cy: CY, ry: maxRy + 7, rx: (maxRy + 7) * 2 };
    [comp.x, comp.y] = onEllipse(comp.orbit, rf(0, 2 * Math.PI));
    comp.closeGap = 1;
    placeGroupStars(comp);
    const mini = comp.close ? [3, 5] : [2, 4];
    mini.forEach((ry, k) => {
      const au = bandAu(k);
      sys.bands.push({ group: comp.id, index: k, cx: comp.x, cy: comp.y, ry, rx: ry * 2, au, zone: zoneOf(au, comp.lum), content: 'empty', bodyId: null });
    });
  }

  // 4. Decide what each band holds. Belts only around the primary, never in band 1, and never
  // on neighbouring bands (two thick rings that close together merge into one wall).
  let belts = 0, lastBelt = -9;
  for (const b of sys.bands) {
    const r = rnd();
    if (b.group === primary.id && b.index >= 1 && belts < 2 && b.index - lastBelt > 1 && r < beltChance) { b.content = 'belt'; belts++; lastBelt = b.index; }
    else if (r < (b.group === primary.id ? 0.84 : 0.6)) b.content = 'planet';
  }

  // 5. Belts first (they shape where everything else may go).
  const objs = [];
  const beltBodies = [];
  for (const b of sys.bands.filter((bb) => bb.content === 'belt')) {
    const gaps = [];
    const g0 = rf(0, 2 * Math.PI);
    for (let i = 0; i < 3; i++) { const a = (g0 + (i * 2 * Math.PI) / 3 + rf(-0.4, 0.4) + 2 * Math.PI) % (2 * Math.PI); gaps.push([r2(a), r2(Math.min(2 * Math.PI, a + 0.35))]); }
    const belt = { id: `${id}/b${sys.bodies.length + 1}`, kind: 'belt', parentId: b.group, group: primary.letters, band: b.index, designation: '',
      class: 'Belt', cx: b.cx, cy: b.cy, rx: b.rx, ry: b.ry, gaps, zone: b.zone, deposits: rollDeposits(rnd, 'Belt', opts.profile), surveyValue: BELT_SURVEY, x: 0, y: 0 };
    [belt.x, belt.y] = onEllipse(belt, gaps[0][1] + 0.15);
    b.bodyId = belt.id;
    sys.bodies.push(belt);
    beltBodies.push(belt);
  }
  const inAnyBelt = (x, y) => beltBodies.some((bl) => beltCell(bl, x, y, true));
  const cheb = (a, x, y) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));
  for (const s of sys.stars) objs.push({ x: s.x, y: s.y, star: true, family: s.group });
  const freeAt = (x, y, minGap, family) => inb(x, y) && x > 0 && y > 0 && x < MW - 1 && y < MH - 1 && !inAnyBelt(x, y) &&
    objs.every((o) => (o.family === family && !o.star ? !(o.x === x && o.y === y) : cheb(o, x, y) >= (o.star ? 3 : minGap)));

  // 6. Planets on their bands, then their moons.
  const describe = (body, cls, zone, au, lum, isMoon) => {
    const info = CLASS_INFO[cls];
    body.class = cls;
    body.size = isMoon ? pick(['tiny', 'small']) : pick(info.sizes);
    body.gravity = r1(GRAVITY[body.size] * rf(0.8, 1.2));
    body.tempC = tempC(au, lum) + info.heat;
    body.atmosphere = isMoon && cls !== 'Volcanic' ? 'none' : info.atmosphere;
    body.hazards = info.hazards.slice();
    if (zone === 'inner' && cls !== 'Gas Giant') body.hazards.push('high radiation');
    if (body.tempC > 200 && !body.hazards.includes('extreme heat')) body.hazards.push('extreme heat');
    body.ice = body.tempC < -20;
    body.biology = cls === 'Habitable' ? (rnd() < 0.7 ? 'complex life' : 'microbial life')
      : cls === 'Oceanic' ? (rnd() < 0.5 ? 'marine life' : 'microbial life')
        : cls === 'Terrestrial' && rnd() < 0.3 ? 'microbial life' : 'none';
    body.rings = cls === 'Gas Giant' ? rnd() < 0.5 : cls === 'Ice' ? rnd() < 0.1 : false;
    body.deposits = rollDeposits(rnd, cls, opts.profile);
    body.surveyValue = isMoon ? MOON_SURVEY : info.survey;
    body.zone = zone;
  };
  for (const b of sys.bands.filter((bb) => bb.content === 'planet')) {
    const group = sys.groups.find((g) => g.id === b.group);
    let pos = null;
    for (let t = 0; t < 40 && !pos; t++) {
      const [x, y] = onEllipse(b, rf(0, 2 * Math.PI));
      if (freeAt(x, y, 2, null)) pos = [x, y];
    }
    if (!pos) { b.content = 'empty'; continue; }
    const pool = ZONE_CLASSES[b.zone].filter(([c]) => c !== 'Gas Giant' || (b.index >= 2 && b.group === primary.id));
    let cls = weighted(pool);
    if (rnd() < oddChance) cls = 'Artificial'; else if (rnd() < oddChance) cls = 'Exotic';
    const planet = { id: `${id}/b${sys.bodies.length + 1}`, kind: 'planet', parentId: group.id, group: group.letters, band: b.index, designation: '', x: pos[0], y: pos[1] };
    describe(planet, cls, b.zone, b.au, group.lum, false);
    b.bodyId = planet.id;
    sys.bodies.push(planet);
    objs.push({ x: pos[0], y: pos[1], family: planet.id });
    const [m0, m1] = CLASS_INFO[cls].moons;
    const offsets = [[2, 0], [-2, 0], [3, 1], [-3, -1], [3, -1], [-3, 1], [0, 2], [0, -2]];
    for (let m = 0, want = ri(m0, m1), oi = 0; m < want && oi < offsets.length; oi++) {
      const x = pos[0] + offsets[oi][0], y = pos[1] + offsets[oi][1];
      if (!freeAt(x, y, 2, planet.id)) continue;
      const moon = { id: `${id}/b${sys.bodies.length + 1}`, kind: 'moon', parentId: planet.id, group: group.letters, band: null, designation: '', x, y };
      describe(moon, weighted(MOON_CLASSES[b.zone]), b.zone, b.au, group.lum, true);
      sys.bodies.push(moon);
      objs.push({ x, y, family: planet.id });
      m++;
    }
  }

  // 7. Stations orbit a planet or moon; failing that, a star group on an empty band.
  const nStations = opts.start ? 2 : ri(0, opts.maxStations ?? 2);
  const shopIds = Object.keys(CATALOG).filter((k) => CATALOG[k].slot !== 'shift');
  const parents = sys.bodies.filter((bd) => bd.kind === 'planet').sort((a, b) => a.band - b.band);
  for (let s = 0; s < nStations; s++) {
    let placed = null;
    for (const par of parents.slice(s).concat(parents.slice(0, s))) {
      for (const [dx, dy] of [[0, 2], [0, -2], [2, 1], [-2, -1], [4, 0], [-4, 0]]) {
        if (freeAt(par.x + dx, par.y + dy, 2, par.id)) { placed = { x: par.x + dx, y: par.y + dy, parentId: par.id }; break; }
      }
      if (placed) break;
    }
    if (!placed) {
      for (const b of sys.bands.filter((bb) => bb.content === 'empty')) {
        for (let t = 0; t < 30 && !placed; t++) { const [x, y] = onEllipse(b, rf(0, 2 * Math.PI)); if (freeAt(x, y, 2, null)) placed = { x, y, parentId: b.group, band: b.index }; }
        if (placed) { b.content = 'station'; break; }
      }
    }
    if (!placed) continue;
    const shop = [];
    for (let k = 0; k < 4; k++) shop.push({ id: pick(shopIds), level: rnd() < 0.3 ? 2 : 1 });
    const stn = { id: `${id}/s${s + 1}`, name: `${randomName(rnd)} ${pick(['Station', 'Outpost', 'Dock', 'Hub'])}`, shop, ...placed };
    sys.stations.push(stn);
    objs.push({ x: stn.x, y: stn.y, family: stn.parentId });
  }
  if (opts.start && sys.stations.length) sys.start = sys.stations[0].id;

  // 8. Nebula patches (drawn when the grid is built).
  if (rnd() < nebulaChance) for (let n = ri(1, 2); n > 0; n--) sys.nebulae.push({ x: ri(6, MW - 7), y: ri(4, MH - 5), size: ri(80, 200), seed: ri(1, 1e9) });

  // 9. Formal designations, only now that the orbit order is final.
  for (const group of sys.groups) {
    sys.bodies.filter((bd) => bd.kind === 'planet' && bd.parentId === group.id).sort((a, b) => a.band - b.band)
      .forEach((p, i) => {
        p.designation = `${group.designation} ${ROMAN[i]}`;
        sys.bodies.filter((m) => m.kind === 'moon' && m.parentId === p.id).forEach((m, j) => { m.designation = `${p.designation} ${MOON_LETTERS[j]}`; });
      });
  }
  beltBodies.sort((a, b) => a.band - b.band).forEach((bl, i) => { bl.designation = `${name} Belt ${ROMAN[i]}`; });
  return sys;
}

// What the starting system must offer (checked by world.js, which retries until it holds).
// START_SURVEY_VALUE keeps the 1200cr Shift Drive affordable from the start system alone:
// 400cr start + about 320cr from the spare modules + at least 800cr of first surveys.
const START_SURVEY_VALUE = 800;
function startReady(sys) {
  const surveyable = sys.bodies.filter((b) => b.kind === 'planet' || b.kind === 'moon').length;
  return sys.stations.length >= 2 && surveyable >= 4 && sys.bodies.reduce((a, b) => a + b.surveyValue, 0) >= START_SURVEY_VALUE && sys.bodies.some((b) => b.kind === 'belt') &&
    sys.bodies.some((b) => b.class === 'Gas Giant' && b.deposits.some((d) => d.resource === 'shift_gas'));
}

module.exports = { genSystem, startReady, beltCell, polar };
