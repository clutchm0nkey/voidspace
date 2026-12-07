'use strict';
// The galaxy map: tile types, names, and seeded procedural generation.
const { mulberry32, clamp, S } = require('./util');
const { CATALOG } = require('./catalog');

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

module.exports = { MW, MH, T, TILE, inb, idx, randomName, SHIP_PREFIX, randomUniverseName, randomCaptainName,
  genGalaxy, nearStar };
