'use strict';
// Shift travel between star systems, and the emergency tow. Distances are measured on the
// galaxy-wide grid of system positions (world.globalPos).
const { S } = require('./util');
const { CATALOG, shipStats } = require('./catalog');
const { MW, MH, T, idx, inb } = require('./galaxy');
const { ensureSystem, findSector, globalPos } = require('./world');
const { enterSystem, systemState, reveal, dock, log } = require('./sim');

const skeleton = (gal, id) => { const sec = findSector(gal, id); return sec ? sec.systems.find((s) => s.id === id) || null : null; };

// Can the ship jump to this system right now? { ok, reason, dist, cost }. The checks run in a
// fixed order so the player always sees the first thing to fix.
function jumpInfo(game, targetId) {
  const gal = game.universe.world.galaxy, { ship } = game, st = shipStats(ship), d = ship.slots.shift;
  const target = skeleton(gal, targetId);
  const out = (reason) => ({ ok: !reason, reason, dist, cost, target });
  if (!target || systemState(game, target) === 'unknown') return { ok: false, reason: 'Unknown destination', dist: 0, cost: 0, target };
  const a = globalPos(gal, skeleton(gal, game.systemId)), b = globalPos(gal, target);
  const dist = Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;
  const stats = d ? CATALOG[d.id].stats(d.level) : null;
  const cost = Math.max(1, Math.ceil(dist * (stats ? stats.shiftUse : 1)));
  if (target.id === game.systemId) return out('You are in this system');
  if (!d) return out('No Shift Drive installed');
  if (d.damaged) return out('Shift Drive damaged: repair at a station');
  if (!d.on) return out('Shift Drive powered off (P on the bridge)');
  if (!st.powerOk) return out(`Power deficit ${st.powerUse}/${st.powerOut}`);
  if (dist > stats.shiftRange) return out(`Out of range: ${dist} > ${stats.shiftRange}`);
  if (ship.shiftFuel < cost) return out(`Not enough Shift Fuel: ${cost} needed, ${ship.shiftFuel} aboard`);
  if (ship.docked) return out('Undock first (D on the bridge)');
  if (ship.course) return out('All stop first (X)');
  return out(null);
}

// An open cell near (x, y): not a star, rock or object, and not right beside a star.
function openCellNear(g, x, y) {
  for (let r = 0; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (!inb(nx, ny) || nx < 1 || ny < 1 || nx > MW - 2 || ny > MH - 2) continue;
      const t = g.tiles[idx(nx, ny)];
      if ((t === T.SPACE || t === T.ORBIT || t === T.NEBULA) && !g.pois.has(idx(nx, ny)) &&
        g.stars.every((s) => Math.max(Math.abs(s.x - nx), Math.abs(s.y - ny)) > 3)) return { x: nx, y: ny };
    }
  }
  return { x: 1, y: 1 };
}

// Jumps arrive outside the outermost orbit, on the side facing where the ship came from.
function arrivalCell(game, from, to) {
  const g = game.g, sys = g.system;
  let dx = from.x - to.x, dy = from.y - to.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  if (!dx && !dy) dx = 1;
  const outer = Math.max(...sys.bands.filter((b) => b.group === sys.groups[0].id).map((b) => b.ry)) + 3;
  const x = Math.round(MW / 2 + dx * outer * 2), y = Math.round(MH / 2 + dy * outer);
  return openCellNear(g, Math.max(1, Math.min(MW - 2, x)), Math.max(1, Math.min(MH - 2, y)));
}

function moveTo(game, targetId) {
  const gal = game.universe.world.galaxy, ship = game.ship;
  const from = globalPos(gal, skeleton(gal, game.systemId)), to = globalPos(gal, skeleton(gal, targetId));
  enterSystem(game, targetId);
  Object.assign(ship, { plan: [], course: null, progress: 0, docked: null }, arrivalCell(game, from, to));
}

function jump(game, targetId) {
  const info = jumpInfo(game, targetId);
  if (!info.ok) { log(game, `Cannot jump: ${info.reason}.`, S.bred); return false; }
  const { ship } = game, hours = 5 + info.dist * 2;
  ship.shiftFuel -= info.cost;
  game.universe.time += hours;
  game.time += hours;
  moveTo(game, targetId);
  reveal(game);
  const sys = game.g.system;
  log(game, `Shift jump complete: ${sys.name} system, ${info.cost} Shift Fuel used (${ship.shiftFuel} left).`, S.bcyan);
  if (!sys.stations.length) log(game, 'No stations in this system. The tow beacon (B) can reach the nearest one.', S.byellow);
  return true;
}

// Adrift with empty tanks: a tug hauls you to the nearest station in the system. In a system
// with no station at all, a long-range tug takes you to the nearest system that has one.
function emergencyTow(game) {
  const { g, ship } = game, gal = game.universe.world.galaxy;
  if (ship.course || ship.docked) return log(game, 'Beacon only works when holding position, undocked.', S.byellow);
  if (g.stations.length) {
    if (ship.fuel > 0.5) return log(game, 'Beacon only works when adrift with empty tanks.', S.byellow);
    const stn = g.stations.slice().sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];
    const fee = Math.min(ship.credits, 150);
    ship.credits -= fee; ship.x = stn.x; ship.y = stn.y; ship.fuel = 15;
    log(game, `A tug hauls you to ${stn.name}. Fee: ${fee}cr.`, S.byellow);
    dock(game, stn);
    reveal(game);
    return;
  }
  const here = globalPos(gal, skeleton(gal, game.systemId));
  const others = gal.sectors.flatMap((s) => s.systems).filter((s) => s.id !== game.systemId)
    .map((s) => ({ s, d: Math.hypot(globalPos(gal, s).x - here.x, globalPos(gal, s).y - here.y) })).sort((a, b) => a.d - b.d);
  const dest = others.find(({ s }) => ensureSystem(gal, s.id, game.universe.world.wrecks).stations.length);
  if (!dest) return log(game, 'No station answers the beacon.', S.bred);
  const fee = Math.min(ship.credits, 300);
  ship.credits -= fee;
  moveTo(game, dest.s.id);
  const stn = game.g.stations[0];
  Object.assign(ship, { x: stn.x, y: stn.y, fuel: Math.max(ship.fuel, 15) });
  log(game, `A long-range tug hauls you to ${stn.name} in the ${dest.s.name} system. Fee: ${fee}cr.`, S.byellow);
  dock(game, stn);
  reveal(game);
}

module.exports = { jumpInfo, jump, emergencyTow, skeleton };
