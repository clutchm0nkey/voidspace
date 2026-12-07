'use strict';
// Ship modules: slots, the CATALOG of equipment, prices and derived ship stats.

const SLOTS = ['engine', 'reactor', 'nav', 'sensors', 'shield', 'utility', 'shift'];

const SLOT_LABEL = { engine: 'ENGINE', reactor: 'REACTOR', nav: 'NAV', sensors: 'SENSORS', shield: 'SHIELD', utility: 'UTILITY', shift: 'SHIFT' };

const SLOT_CODE = { engine: 'EN', reactor: 'RX', nav: 'NV', sensors: 'SN', shield: 'SH', utility: 'UT', shift: 'SD' };

const MAX_LEVEL = 3;

const SHIFT_TANK = 8; // Shift Fuel capacity (VS-003 Part 2)

const MATERIALS_HOLD = 20; // units of raw materials (shift gas, exotic gas)

// stats(level) returns the numbers the module contributes; describe() turns them into text.
const CATALOG = {
  ion_drive: {
    name: 'Ion Drive', slot: 'engine', power: 2, price: 200, desc: 'Slow and frugal.',
    stats: (l) => ({ speed: 2 + l, fuelPerCell: 0.6 - 0.1 * l }),
    describe: (s) => `Speed ${s.speed} cells/s, ${s.fuelPerCell.toFixed(2)} fuel/cell`,
  },
  fusion_thruster: {
    name: 'Fusion Thruster', slot: 'engine', power: 4, price: 450, desc: 'Fast and thirsty.',
    stats: (l) => ({ speed: 5 + 2 * l, fuelPerCell: 1.6 - 0.2 * l }),
    describe: (s) => `Speed ${s.speed} cells/s, ${s.fuelPerCell.toFixed(2)} fuel/cell`,
  },
  fission: {
    name: 'Fission Reactor', slot: 'reactor', power: 0, price: 300, desc: 'Reliable baseline power.',
    stats: (l) => ({ powerOut: 6 + 3 * l }),
    describe: (s) => `Generates ${s.powerOut} power`,
  },
  cold_fusion: {
    name: 'Cold Fusion Core', slot: 'reactor', power: 0, price: 900, desc: 'Power for big loadouts.',
    stats: (l) => ({ powerOut: 12 + 4 * l }),
    describe: (s) => `Generates ${s.powerOut} power`,
  },
  nav_basic: {
    name: 'Nav Computer', slot: 'nav', power: 1, price: 150, desc: 'Plots straight lines. Ignores hazards.',
    stats: (l) => ({ waypoints: l + 1, range: 15 + 10 * l, smart: false }),
    describe: (s) => `${s.waypoints} waypoints, leg range ${s.range}, direct routing`,
  },
  nav_tactical: {
    name: 'Tactical Navigator', slot: 'nav', power: 2, price: 500, desc: 'Routes around asteroids/nebulae.',
    stats: (l) => ({ waypoints: 2 + 2 * l, range: 30 + 15 * l, smart: true }),
    describe: (s) => `${s.waypoints} waypoints, leg range ${s.range}, avoids hazards`,
  },
  sensor_array: {
    name: 'Sensor Array', slot: 'sensors', power: 1, price: 150, desc: 'Charts nearby space.',
    stats: (l) => ({ radius: 3 + 2 * l, nebulaSight: false }),
    describe: (s) => `Scan radius ${s.radius} (1 inside nebulae)`,
  },
  deep_scanner: {
    name: 'Deep Scanner', slot: 'sensors', power: 3, price: 550, desc: 'Long range, sees through nebulae.',
    stats: (l) => ({ radius: 7 + 3 * l, nebulaSight: true }),
    describe: (s) => `Scan radius ${s.radius}, works in nebulae`,
  },
  deflector: {
    name: 'Deflector Shield', slot: 'shield', power: 2, price: 350, desc: 'Shrugs off rocks.',
    stats: (l) => ({ absorb: Math.min(0.9, 0.25 + 0.2 * l) }),
    describe: (s) => `Absorbs ${Math.round(s.absorb * 100)}% asteroid damage`,
  },
  fuel_scoop: {
    name: 'Fuel Scoop', slot: 'utility', power: 1, price: 250, desc: 'Skims fuel from stars.',
    stats: (l) => ({ scoop: 1.5 * l }),
    describe: (s) => `+${s.scoop} fuel/s within 2 cells of a star`,
  },
  aux_tank: {
    name: 'Auxiliary Tank', slot: 'utility', power: 0, price: 200, desc: 'More fuel, no power draw.',
    stats: (l) => ({ fuelCapBonus: 40 * l }),
    describe: (s) => `+${s.fuelCapBonus} fuel capacity`,
  },
  // Jumps between star systems. Range is in galaxy grid units; Shift Fuel per jump =
  // ceil(distance x fuel use). A damaged drive (m.damaged) cannot jump until repaired.
  shift_drive: {
    name: 'Shift Drive', slot: 'shift', power: 2, price: 1200, desc: 'Jumps between star systems.',
    stats: (l) => ({ shiftRange: [4, 7, 11][l - 1], shiftUse: [1, 0.8, 0.6][l - 1] }),
    describe: (s) => `Jump range ${s.shiftRange}, ${s.shiftUse} Shift Fuel per unit of distance`,
  },
};

const mod = (id, level = 1) => ({ id, level, on: true });

const upgradeCost = (m) => Math.round(CATALOG[m.id].price * 0.6 * m.level);

const buyPrice = (item) => Math.round(CATALOG[item.id].price * (1 + 0.8 * (item.level - 1)));

function shipStats(ship) {
  // Defaults = what you get with an empty or unpowered slot.
  const s = { speed: 0, fuelPerCell: 1, powerOut: 0, powerUse: 0, waypoints: 1, range: 8, smart: false,
    radius: 1, nebulaSight: false, absorb: 0, scoop: 0, fuelCapBonus: 0, shiftRange: 0, shiftUse: 1 };
  for (const slot of SLOTS) {
    const m = ship.slots[slot];
    if (!m) continue;
    const def = CATALOG[m.id];
    if (slot === 'reactor') { Object.assign(s, def.stats(m.level)); continue; }
    if (!m.on) continue;
    s.powerUse += def.power;
    Object.assign(s, def.stats(m.level));
  }
  s.fuelCap = 100 + s.fuelCapBonus;
  s.shiftCap = SHIFT_TANK;
  s.powerOk = s.powerUse <= s.powerOut;
  return s;
}

module.exports = { SLOTS, SLOT_LABEL, SLOT_CODE, MAX_LEVEL, MATERIALS_HOLD, CATALOG, mod, upgradeCost, buyPrice, shipStats };
