'use strict';
// The flight grid every star system is drawn on: size, tile types and how they look, plus names.
const { S } = require('./util');

const MW = 120, MH = 60;

const T = { SPACE: 0, STAR: 1, PLANET: 2, STATION: 3, ASTEROID: 4, NEBULA: 5, ORBIT: 6, MOON: 7 };

const TILE = {
  [T.SPACE]: { ch: '.', st: S.gray, name: 'Open space' },
  [T.STAR]: { ch: '*', st: S.bold + S.byellow, name: 'Star' },
  [T.PLANET]: { ch: 'o', st: S.bgreen, name: 'Planet' },
  [T.STATION]: { ch: '#', st: S.bold + S.bmagenta, name: 'Station' },
  [T.ASTEROID]: { ch: '%', st: S.yellow, name: 'Asteroid belt' },
  [T.NEBULA]: { ch: '~', st: S.blue, name: 'Nebula' },
  [T.ORBIT]: { ch: ':', st: S.dim + S.cyan, name: 'Orbit track' },
  [T.MOON]: { ch: 'c', st: S.green, name: 'Moon' },
};

const SYL = ['ka', 'ze', 'tor', 'vex', 'li', 'an', 'mon', 'dra', 'qui', 'sol', 'nar', 'ith', 'ul', 'bel', 'cor', 'ny', 'os', 'rha', 'tes', 'pho'];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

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

function nearStar(g, x, y, r) {
  return g.stars.some((s) => Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) <= r);
}

module.exports = { MW, MH, T, TILE, ROMAN, inb, idx, randomName, SHIP_PREFIX, randomUniverseName, randomCaptainName,
  nearStar };
