'use strict';
// Station services: fuel, repairs, upgrades, the market, Shift Fuel, the refinery, raw
// materials and sector charts. Prices follow the station (priceMult: owner and danger).
// Abandoned stations only offer fuel and repairs, at double price.
const { S } = require('./util');
const { MAX_LEVEL, MATERIALS_HOLD, CATALOG, mod, upgradeCost, buyPrice, shipStats } = require('./catalog');
const { RESOURCES } = require('./resources');
const { findSector } = require('./world');
const { log, chartSector } = require('./sim');

const SHIFT_FUEL_PRICE = 30, REFINE_FEE = 5, SYNTH_FEE = 25, SYNTH_INPUT = 3, CHARTS_PRICE = 100, CHARTS_RANGE = 2, DRIVE_REPAIR = 100;
const SELL_MAX = 6, SELL_RECOVER = 120; // a station buys at most 6 of a material, recovering 1 unit per 120 of universe time

const price = (stn, base) => Math.round(base * (stn.priceMult || 1) * (stn.abandoned ? 2 : 1));
const held = (ship) => Object.values(ship.materials).reduce((a, b) => a + b, 0);
const units = (ship, id) => Math.floor((ship.materials[id] || 0) + 1e-9);

function docked(game, what) {
  const stn = game.ship.docked;
  if (!stn) { log(game, `${what} requires a station.`, S.byellow); return null; }
  return stn;
}
function working(game, what) {
  const stn = docked(game, what);
  if (stn && stn.abandoned) { log(game, `${stn.name} is abandoned: only fuel and repairs work here.`, S.byellow); return null; }
  return stn;
}

function refuel(game) {
  const { ship } = game, st = shipStats(ship), stn = docked(game, 'Refuelling');
  if (!stn) return;
  const each = price(stn, 2);
  const n = Math.min(Math.floor(st.fuelCap - ship.fuel), Math.floor(ship.credits / each));
  if (n <= 0) return log(game, ship.fuel >= st.fuelCap - 1 ? 'Tanks already full.' : 'Not enough credits.', S.byellow);
  ship.fuel += n; ship.credits -= n * each;
  log(game, `Refuelled ${n} units for ${n * each}cr.`, S.bgreen);
}

// Hull first, then a damaged Shift Drive.
function repair(game) {
  const { ship } = game, stn = docked(game, 'Repairs');
  if (!stn) return;
  const each = price(stn, 3), drive = ship.slots.shift;
  const hp = Math.min(Math.ceil(ship.maxHull - ship.hull), Math.floor(ship.credits / each));
  if (hp > 0) {
    ship.hull = Math.min(ship.maxHull, ship.hull + hp); ship.credits -= hp * each;
    log(game, `Repaired ${hp} hull for ${hp * each}cr.`, S.bgreen);
  }
  if (drive && drive.damaged && ship.hull >= ship.maxHull) {
    const fee = price(stn, DRIVE_REPAIR);
    if (ship.credits < fee) return log(game, `Shift Drive repair costs ${fee}cr.`, S.bred);
    ship.credits -= fee; drive.damaged = false;
    return log(game, `Shift Drive repaired for ${fee}cr.`, S.bgreen);
  }
  if (hp <= 0) log(game, ship.hull >= ship.maxHull ? 'Hull is intact.' : 'Not enough credits.', S.byellow);
}

function upgrade(game, slot) {
  const { ship } = game, m = ship.slots[slot], stn = working(game, 'Upgrades');
  if (!stn) return;
  if (!m) return log(game, 'Slot is empty.', S.byellow);
  if (m.level >= MAX_LEVEL) return log(game, `${CATALOG[m.id].name} is already Mk${MAX_LEVEL}.`, S.byellow);
  const cost = price(stn, upgradeCost(m));
  if (ship.credits < cost) return log(game, `Upgrade costs ${cost}cr; you have ${ship.credits}cr.`, S.bred);
  ship.credits -= cost; m.level++;
  log(game, `${CATALOG[m.id].name} upgraded to Mk${m.level}.`, S.bgreen);
}

function buy(game, i) {
  const { ship } = game, stn = ship.docked, item = stn && stn.shop[i];
  if (!item) return;
  const cost = price(stn, buyPrice(item));
  if (ship.credits < cost) return log(game, `${CATALOG[item.id].name} costs ${cost}cr.`, S.bred);
  ship.credits -= cost;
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

function buyShiftFuel(game) {
  const { ship } = game, stn = working(game, 'Shift Fuel');
  if (!stn) return;
  const cost = price(stn, SHIFT_FUEL_PRICE);
  if (ship.shiftFuel >= shipStats(ship).shiftCap) return log(game, 'Shift Fuel tank is full.', S.byellow);
  if (ship.credits < cost) return log(game, `Shift Fuel costs ${cost}cr a unit.`, S.bred);
  ship.credits -= cost; ship.shiftFuel++;
  log(game, `Bought 1 Shift Fuel for ${cost}cr (${ship.shiftFuel}/${shipStats(ship).shiftCap}).`, S.bgreen);
}

// Refinery: raw shift gas -> Shift Fuel, one for one, as much as the tank takes.
function refine(game) {
  const { ship } = game, stn = working(game, 'Refining');
  if (!stn) return;
  if (!stn.refinery) return log(game, `${stn.name} has no refinery.`, S.byellow);
  const each = price(stn, REFINE_FEE);
  const n = Math.min(units(ship, 'shift_gas'), shipStats(ship).shiftCap - ship.shiftFuel, Math.floor(ship.credits / each));
  if (n <= 0) return log(game, !units(ship, 'shift_gas') ? 'No raw shift gas in the hold.' : ship.credits < each ? 'Not enough credits.' : 'Shift Fuel tank is full.', S.byellow);
  ship.materials.shift_gas -= n; ship.shiftFuel += n; ship.credits -= n * each;
  log(game, `Refined ${n} shift gas into Shift Fuel for ${n * each}cr.`, S.bgreen);
}

// Refinery: synthesise 1 shift gas from 3 exotic gas.
function synthesise(game) {
  const { ship } = game, stn = working(game, 'Refining');
  if (!stn) return;
  if (!stn.refinery) return log(game, `${stn.name} has no refinery.`, S.byellow);
  const fee = price(stn, SYNTH_FEE);
  if (units(ship, 'exotic_gases') < SYNTH_INPUT) return log(game, `Synthesis needs ${SYNTH_INPUT} exotic gas.`, S.byellow);
  if (ship.credits < fee) return log(game, `Synthesis costs ${fee}cr.`, S.bred);
  ship.materials.exotic_gases -= SYNTH_INPUT; ship.materials.shift_gas = (ship.materials.shift_gas || 0) + 1; ship.credits -= fee;
  log(game, `Synthesised 1 shift gas from ${SYNTH_INPUT} exotic gas for ${fee}cr.`, S.bgreen);
}

function buyMaterial(game, id) {
  const { ship } = game, stn = working(game, 'Trading');
  if (!stn || !stn.materials[id]) return;
  const cost = price(stn, stn.materials[id]);
  if (held(ship) + 1 > MATERIALS_HOLD) return log(game, `Materials hold is full (${MATERIALS_HOLD}).`, S.byellow);
  if (ship.credits < cost) return log(game, `${RESOURCES[id].name} costs ${cost}cr.`, S.bred);
  ship.credits -= cost; ship.materials[id] = (ship.materials[id] || 0) + 1;
  log(game, `Bought 1 ${RESOURCES[id].name.toLowerCase()} for ${cost}cr.`, S.bgreen);
}

// How much of a material the station will buy now: demand recovers 1 unit per SELL_RECOVER time, capped at SELL_MAX.
function demandFor(stn, id, time) {
  const base = stn.demand && stn.demand[id] !== undefined ? stn.demand[id] : SELL_MAX;
  const at = (stn.demandAt && stn.demandAt[id]) || 0;
  return Math.min(SELL_MAX, base + Math.floor((time - at) / SELL_RECOVER));
}

// Sell raw materials at floor(value / 2) cr a unit (never the station price), up to what it buys now.
function sellMaterial(game, id) {
  const { ship } = game, stn = working(game, 'Trading');
  if (!stn) return;
  const each = Math.floor(RESOURCES[id].value / 2);
  const want = demandFor(stn, id, game.universe.time);
  if (want <= 0) return log(game, `${stn.name} is not buying ${RESOURCES[id].name} right now.`, S.byellow);
  const n = Math.min(units(ship, id), want);
  if (n <= 0) return log(game, `No ${RESOURCES[id].name.toLowerCase()} in the hold.`, S.byellow);
  ship.materials[id] -= n; // fractional remainders stay in the hold
  ship.credits += n * each;
  if (!stn.demand) stn.demand = {};
  if (!stn.demandAt) stn.demandAt = {};
  stn.demand[id] = want - n;
  stn.demandAt[id] = game.universe.time;
  log(game, `Sold ${n} ${RESOURCES[id].name.toLowerCase()} for ${n * each}cr.`, S.bgreen);
}

// Charts of every sector within CHARTS_RANGE of the station's sector.
function buyCharts(game) {
  const { ship } = game, stn = working(game, 'Charts');
  if (!stn) return;
  const cost = price(stn, CHARTS_PRICE);
  if (ship.credits < cost) return log(game, `Sector charts cost ${cost}cr.`, S.bred);
  const gal = game.universe.world.galaxy, here = findSector(gal, stn.id);
  ship.credits -= cost;
  const near = gal.sectors.filter((s) => Math.max(Math.abs(s.x - here.x), Math.abs(s.y - here.y)) <= CHARTS_RANGE);
  for (const s of near) chartSector(game, s.id);
  log(game, `Bought charts of ${near.length} sectors for ${cost}cr.`, S.bgreen);
}

// The market list on the bridge: every row has a label and an action.
function marketRows(game) {
  const { ship } = game, stn = ship.docked, rows = [];
  if (!stn) return rows;
  const row = (label, act, style = S.white) => rows.push({ label, act, style });
  stn.shop.forEach((it, i) => row(`BUY  ${CATALOG[it.id].name} Mk${it.level} [${CATALOG[it.id].slot}] ${price(stn, buyPrice(it))}cr`, () => buy(game, i)));
  if (!stn.abandoned) {
    row(`BUY  Shift Fuel (${ship.shiftFuel}/${shipStats(ship).shiftCap}) ${price(stn, SHIFT_FUEL_PRICE)}cr`, () => buyShiftFuel(game), S.bcyan);
    for (const id of Object.keys(stn.materials)) row(`BUY  ${RESOURCES[id].name} ${price(stn, stn.materials[id])}cr`, () => buyMaterial(game, id), S.bcyan);
    if (stn.refinery) {
      row(`REFINE shift gas -> Shift Fuel ${price(stn, REFINE_FEE)}cr each`, () => refine(game), S.byellow);
      row(`SYNTH ${SYNTH_INPUT} exotic gas -> shift gas ${price(stn, SYNTH_FEE)}cr`, () => synthesise(game), S.byellow);
    }
    row(`BUY  Sector charts (range ${CHARTS_RANGE}) ${price(stn, CHARTS_PRICE)}cr`, () => buyCharts(game), S.bcyan);
    for (const mid of Object.keys(ship.materials)) {
      const whole = units(ship, mid);
      if (whole < 1) continue;
      row(`SELL ${RESOURCES[mid].name} x${whole} (buys ${demandFor(stn, mid, game.universe.time)}) ${Math.floor(RESOURCES[mid].value / 2)}cr each`, () => sellMaterial(game, mid), S.gray);
    }
    ship.cargo.forEach((c, i) => row(`SELL ${CATALOG[c.id].name} Mk${c.level} ${Math.round(buyPrice(c) * 0.4)}cr`, () => sell(game, i), S.gray));
  }
  return rows;
}

module.exports = { refuel, repair, upgrade, buy, sell, buyShiftFuel, refine, synthesise, sellMaterial, buyCharts, marketRows, price };
