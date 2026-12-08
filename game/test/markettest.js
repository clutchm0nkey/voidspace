'use strict';
// VS-003 Part 3 step 7 checks: limited material selling (at most 6 units per material, recovering
// over time, at floor(value / 2) regardless of priceMult), no selling at abandoned stations, the
// market row format, and that no generated station sells a material below its resource value.
const { newGame } = require('../src/sim');
const { sellMaterial, marketRows } = require('../src/stations');
const { genWorld, ensureSystem } = require('../src/world');
const { RESOURCES } = require('../src/resources');

function assert(c, m) { if (!c) throw new Error(m); console.log('ok   ' + m); }

function selftestMarket(tmp) {
  // --- a working station buys salvage at floor(14 / 2) = 7cr, at most 6 at a time, recovering over time
  let game = null;
  for (let s = 1; s <= 20 && !game; s++) {
    const gm = newGame(s * 71 + 5, 'Market Test', 'Hawker');
    const stn = gm.g.stations.find((x) => !x.abandoned);
    if (stn) { game = gm; game.stn = stn; game.ship.docked = stn; }
  }
  assert(game, 'found a game docked at a working station');
  const { stn } = game, mid = 'salvage';
  stn.priceMult = 2.5; // the sell price must ignore the station's price multiplier
  game.ship.materials[mid] = 10.5;
  game.ship.credits = 0;
  sellMaterial(game, mid);
  assert(game.ship.credits === 42 && Math.abs(game.ship.materials[mid] - 4.5) < 1e-9,
    'a station buys at most 6 whole units at floor(value / 2), whatever the priceMult');

  game.log.length = 0;
  sellMaterial(game, mid);
  assert(game.ship.credits === 42 && Math.abs(game.ship.materials[mid] - 4.5) < 1e-9 &&
    game.log.some((l) => l.msg === `${stn.name} is not buying ${RESOURCES[mid].name} right now.`),
    'a second sale right away sells nothing and logs the not-buying line');

  game.universe.time += 120;
  sellMaterial(game, mid);
  assert(game.ship.credits === 49 && Math.abs(game.ship.materials[mid] - 3.5) < 1e-9,
    'after 120 units of universe time the station buys 1 more unit');

  game.universe.time += 720;
  sellMaterial(game, mid);
  assert(game.ship.credits === 70 && Math.abs(game.ship.materials[mid] - 0.5) < 1e-9,
    'after 720 more units the demand is back to 6 (all 3 whole units held are bought)');

  game.universe.time += 12000; // demand recovery is capped: demand is 6, not 100
  game.ship.materials[mid] = 10.5;
  sellMaterial(game, mid);
  assert(game.ship.credits === 112 && Math.abs(game.ship.materials[mid] - 4.5) < 1e-9,
    'demand recovery cannot exceed 6 units, so a long wait still sells only 6');

  game.ship.materials[mid] = 0.5;
  game.log.length = 0;
  sellMaterial(game, mid);
  assert(game.ship.credits === 112 && Math.abs(game.ship.materials[mid] - 0.5) < 1e-9,
    'fractional units are not sold');

  // --- the market row: one per raw material with at least 1 whole unit, in the fixed format
  stn.demand = {}; stn.demandAt = {};
  game.ship.materials = { [mid]: 3.2 };
  const sellRow = marketRows(game).find((r) => r.label.startsWith('SELL'));
  assert(sellRow && sellRow.label === `SELL ${RESOURCES[mid].name} x3 (buys 6) 7cr each`,
    'the market row reads "SELL <material> x<n> (buys <demand>) <price>cr each"');
  assert(!marketRows(game).some((r) => r.label.includes('common_metals')),
    'a material with no whole unit in the hold gets no market row');

  // --- abandoned stations: no SELL rows at all, and sellMaterial buys nothing
  stn.abandoned = true;
  game.ship.materials = { [mid]: 10 };
  game.log.length = 0;
  sellMaterial(game, mid);
  assert(!marketRows(game).some((r) => r.label.startsWith('SELL')) && game.ship.credits === 112 && game.ship.materials[mid] === 10,
    'an abandoned station shows no SELL rows and does not buy');
  stn.abandoned = false;

  // --- sweep: over 40 galaxies, no station of a generated system sells below the resource value
  let checked = 0, sold = 0, bad = null;
  for (let seed = 1; seed <= 40 && !bad; seed++) {
    const gal = genWorld(seed);
    for (const sec of gal.sectors.slice(0, 3)) for (const skel of sec.systems) {
      const sys = ensureSystem(gal, skel.id);
      for (const stn2 of sys.stations) for (const m2 of Object.keys(stn2.materials)) {
        checked++;
        if (stn2.materials[m2] < RESOURCES[m2].value) bad = `station ${stn2.id} sells ${m2} at ${stn2.materials[m2]}, below its value ${RESOURCES[m2].value}`;
        if (m2 === 'exotic_gases') sold++;
      }
    }
  }
  assert(!bad, 'no station in 40 galaxies (3 sectors each) sells a material below its resource value' + (bad ? `: ${bad}` : ''));
  assert(checked > 0 && sold > 0, `the sweep saw ${checked} station material offers, ${sold} of them exotic gas`);
}

module.exports = { selftestMarket };