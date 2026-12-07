'use strict';
// Seeded random numbers, small maths helpers, ANSI styles and text fitting.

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

function fit(s, n) { s = String(s); return s.length > n ? s.slice(0, Math.max(0, n - 1)) + '~' : s.padEnd(n); }

module.exports = { mulberry32, clamp, SQ2, E, S, fit };
