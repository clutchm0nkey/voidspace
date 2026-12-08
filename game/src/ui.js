'use strict';
// Drawing the game views: HUD, bridge, system map, log and help line, game-over box.
const { clamp, S, fit } = require('./util');
const { SLOTS, SLOT_LABEL, SLOT_CODE, MAX_LEVEL, CATALOG, upgradeCost, shipStats } = require('./catalog');
const { MW, MH, T, TILE, inb, idx } = require('./galaxy');
const { astar, planRoute, routeEstimate } = require('./pathing');
const { captainOf, poiAt } = require('./sim');
const { marketRows, price } = require('./stations');
const { helpLine } = require('./controls');
const { targetLines } = require('./systemview');
const { anomalyAt, knownAnomalies } = require('./anomalies');

function newUI() {
  // options: the in-game options menu ({ sel }) while it is open; the game is paused meanwhile.
  return { view: 'bridge', mode: 'slots', slotSel: 0, listSel: 0, cursor: null, tabIdx: -1, sysSel: 0,
    mapSector: null, secCur: { x: 2, y: 2 }, galCur: { x: 0, y: 0 }, options: null, msg: null };
}

const SHIP_ART = [
  '            /\\',
  '           /  \\',
  '          / NV \\',
  '         |------|',
  '         |  SN  |',
  '    _____|------|_____',
  '   / SH  |  RX  |  UT \\',
  '  <______|------|______>',
  '         |  EN  |',
  '          \\_SD_/',
];

function bar(v, max, n) { const f = Math.round(clamp(v / max, 0, 1) * n); return '#'.repeat(f) + '-'.repeat(n - f); }

function levelStyle(frac) { return frac > 0.6 ? S.bgreen : frac > 0.3 ? S.byellow : S.bred; }

function statusText(game) {
  const { ship, g } = game;
  if (game.over) return ['DESTROYED', S.bred];
  if (ship.docked) return [`Docked: ${ship.docked.name}`, S.bmagenta];
  if (ship.course) {
    const est = routeEstimate(game, ship, ship.course.route);
    return shipStats(ship).powerOk ? [`En route  ETA ${est.time.toFixed(1)}s`, S.bgreen] : ['Stalled: power deficit', S.bred];
  }
  if (ship.fuel <= 0.5) return ['ADRIFT', S.bred];
  return [`Holding ${TILE[g.tiles[idx(ship.x, ship.y)]].name}`, S.bcyan];
}

function drawHud(scr, game, ui) {
  const { ship } = game, st = shipStats(ship);
  let x = 1;
  const seg = (t, s) => { scr.put(x, 0, t, s); x += t.length; };
  seg('HULL ', S.gray); seg(`[${bar(ship.hull, ship.maxHull, 8)}]`, levelStyle(ship.hull / ship.maxHull)); seg(` ${Math.ceil(ship.hull)}  `, S.white);
  seg('FUEL ', S.gray); seg(`[${bar(ship.fuel, st.fuelCap, 8)}]`, levelStyle(ship.fuel / st.fuelCap)); seg(` ${Math.floor(ship.fuel)}/${st.fuelCap}  `, S.white);
  seg('PWR ', S.gray); seg(`${st.powerUse}/${st.powerOut}  `, st.powerOk ? S.bgreen : S.bold + S.bred);
  seg('CR ', S.gray); seg(`${ship.credits}  `, S.byellow);
  seg('DATA ', S.gray); seg(`${ship.surveys}  `, S.bgreen);
  const drive = ship.slots.shift;
  seg('SF ', S.gray); seg(`${ship.shiftFuel}/${st.shiftCap}`, drive && drive.damaged ? S.bred : S.bcyan);

  scr.put(1, 1, ' 1 BRIDGE ', ui.view === 'bridge' ? S.inv + S.bcyan : S.gray);
  scr.put(12, 1, ' 2 MAP ', ui.view === 'map' ? S.inv + S.bcyan : S.gray);
  scr.put(20, 1, ' 3 LIST ', ui.view === 'system' ? S.inv + S.bcyan : S.gray);
  scr.put(29, 1, ' 4 SECTOR ', ui.view === 'sector' ? S.inv + S.bcyan : S.gray);
  scr.put(40, 1, ' 5 GALAXY ', ui.view === 'galaxy' ? S.inv + S.bcyan : S.gray);
  const [txt, sty] = statusText(game);
  scr.put(Math.max(52, scr.w - txt.length - 2), 1, fit(txt, scr.w - 53), sty);
}

function drawBridge(scr, game, ui, top, bottom) {
  const { ship, g } = game, st = shipStats(ship);
  const ax = 2, ay = top + 1;
  SHIP_ART.forEach((line, i) => scr.put(ax, ay + i, line, S.white));
  SLOTS.forEach((slot, i) => {
    const code = SLOT_CODE[slot];
    const li = SHIP_ART.findIndex((l) => l.includes(code));
    const m = ship.slots[slot];
    let sty = !m ? S.gray : slot === 'reactor' || m.on ? S.bold + S.bgreen : S.bred;
    if (ui.slotSel === i) sty = S.inv + sty;
    scr.put(ax + SHIP_ART[li].indexOf(code), ay + li, code, sty);
  });
  if (ship.course && st.powerOk) {
    const f = Math.floor(game.time * 10) % 3;
    scr.put(ax + 11, ay + 10, ["''''", 'vVVv', ':;;:'][f], f === 1 ? S.bred : S.byellow);
  }
  const iy = ay + 12;
  if (iy <= bottom) scr.put(1, iy, `Spd ${st.speed}  Scan ${st.radius}  Shld ${Math.round(st.absorb * 100)}%`, S.gray);
  if (iy + 1 <= bottom) scr.put(1, iy + 1, `Nav ${st.waypoints}wp r${st.range} ${st.smart ? 'smart' : 'direct'}`, S.gray);
  if (iy + 2 <= bottom) scr.put(1, iy + 2, `Pos ${ship.x},${ship.y} ${TILE[g.tiles[idx(ship.x, ship.y)]].name}`, S.gray);
  for (let y = top; y <= bottom; y++) scr.put(30, y, '|', S.gray);

  const px = 32, pw = scr.w - px - 1;
  let y = top;
  scr.put(px, y, 'MODULE SLOTS', S.bold + S.bwhite);
  scr.put(px + pw - 7, y++, 'PWR', S.gray);
  SLOTS.forEach((slot, i) => {
    const m = ship.slots[slot], sel = ui.slotSel === i && ui.mode === 'slots';
    const base = sel ? S.inv : '';
    scr.put(px, y, sel ? '>' : ' ', S.bcyan);
    scr.put(px + 2, y, fit(SLOT_LABEL[slot], 8), base + S.bwhite);
    if (!m) scr.put(px + 11, y, fit('-- empty --', pw - 11), base + S.gray);
    else {
      const def = CATALOG[m.id];
      scr.put(px + 11, y, fit(`${def.name} Mk${m.level}`, 22), base + S.white);
      const p = slot === 'reactor' ? `+${def.stats(m.level).powerOut}` : `-${def.power}`;
      scr.put(px + pw - 8, y, p.padStart(3), slot === 'reactor' ? S.bgreen : S.byellow);
      if (slot !== 'reactor') scr.put(px + pw - 4, y, m.on ? ' ON' : 'OFF', m.on ? S.bgreen : S.bred);
    }
    y++;
  });
  y++;
  const slot = SLOTS[ui.slotSel], m = ship.slots[slot];

  if (ui.mode === 'swap') {
    scr.put(px, y++, `REFIT ${SLOT_LABEL[slot]}`, S.bold + S.bcyan);
    const opts = swapOptions(ship, slot);
    if (!opts.length) scr.put(px + 2, y++, 'No compatible modules in cargo.', S.gray);
    opts.forEach((o, i) => {
      if (y > bottom) return;
      const sel = i === ui.listSel;
      const label = o === null ? '(unequip to cargo)' : `${CATALOG[ship.cargo[o].id].name} Mk${ship.cargo[o].level}  ${CATALOG[ship.cargo[o].id].describe(CATALOG[ship.cargo[o].id].stats(ship.cargo[o].level))}`;
      scr.put(px, y, sel ? '>' : ' ', S.bcyan);
      scr.put(px + 2, y++, fit(label, pw - 2), (sel ? S.inv : '') + S.white);
    });
    return;
  }
  if (ui.mode === 'shop') {
    const stn = ship.docked;
    scr.put(px, y++, fit(`MARKET: ${stn.name}${stn.abandoned ? ' (abandoned)' : ''}`, pw), S.bold + S.bmagenta);
    const rows = marketRows(game), win = bottom - y + 1;
    const first = Math.max(0, Math.min(ui.listSel - (win >> 1), rows.length - win));
    rows.slice(first, first + win).forEach((r, k) => {
      const i = first + k, sel = i === ui.listSel;
      scr.put(px, y, sel ? '>' : ' ', S.bcyan);
      scr.put(px + 2, y++, fit(r.label, pw - 2), (sel ? S.inv : '') + r.style);
    });
    if (!rows.length) scr.put(px + 2, y, 'Nothing to trade.', S.gray);
    return;
  }

  if (m) {
    const def = CATALOG[m.id];
    scr.put(px, y++, fit(`${def.name} Mk${m.level} - ${def.desc}`, pw), S.bold + S.bcyan);
    scr.put(px + 2, y++, fit(def.describe(def.stats(m.level)), pw - 2), S.white);
    const up = m.damaged ? 'DAMAGED: repair at a station (R).' : m.level >= MAX_LEVEL ? 'Max level.' : ship.docked ? `U: upgrade to Mk${m.level + 1} for ${price(ship.docked, upgradeCost(m))}cr` : `Upgrade Mk${m.level + 1}: ${upgradeCost(m)}cr (dock first)`;
    scr.put(px + 2, y++, fit(up, pw - 2), S.gray);
  } else {
    scr.put(px, y++, `${SLOT_LABEL[slot]} slot is empty.`, S.gray);
    scr.put(px + 2, y++, 'ENTER to fit a module from cargo.', S.gray);
    y++;
  }
  y++;
  const mats = Object.entries(ship.materials).filter(([, v]) => v >= 0.01).map(([k, v]) => `${k === 'shift_gas' ? 'shift gas' : 'exotic gas'} ${Math.floor(v)}`);
  if (y <= bottom) scr.put(px, y, `CARGO HOLD (${ship.cargo.length})`, S.bold + S.bwhite);
  if (y <= bottom && mats.length) scr.put(px + 16, y, fit(`raw: ${mats.join(', ')}`, pw - 16), S.byellow);
  y++;
  ship.cargo.forEach((c, i) => {
    if (y > bottom) return;
    if (y === bottom && i < ship.cargo.length - 1) { scr.put(px + 2, y++, `+${ship.cargo.length - i} more`, S.gray); return; }
    scr.put(px + 2, y++, fit(`${CATALOG[c.id].name} Mk${c.level} [${SLOT_LABEL[CATALOG[c.id].slot].toLowerCase()}]`, pw - 2), S.white);
  });
}

function swapOptions(ship, slot) {
  const opts = [];
  ship.cargo.forEach((c, i) => { if (CATALOG[c.id].slot === slot) opts.push(i); });
  if (ship.slots[slot] && slot !== 'reactor') opts.push(null);
  return opts;
}


// Cache plan/preview routes so A* only runs when something changed.
function mapRoutes(game, ui) {
  const { ship } = game;
  const key = `${ship.x},${ship.y}|${ship.plan.map((p) => p.x + ',' + p.y).join(';')}|${ui.cursor.x},${ui.cursor.y}|${shipStats(ship).smart}`;
  if (ui.routeKey === key) return ui.routes;
  const plan = ship.plan.length ? planRoute(game, ship, ship.plan) : [];
  const last = ship.plan.length ? ship.plan[ship.plan.length - 1] : ship;
  const preview = last.x === ui.cursor.x && last.y === ui.cursor.y ? [] : astar(game.g, last.x, last.y, ui.cursor.x, ui.cursor.y, shipStats(ship).smart);
  ui.routeKey = key;
  ui.routes = { plan: plan || [], preview, last };
  return ui.routes;
}

function drawMap(scr, game, ui, top, bottom) {
  const { g, ship } = game, st = shipStats(ship);
  // Side panel 34 wide: the 32-char anomaly legend line has to fit at 80 x 24.
  const sideW = 34, vw = scr.w - sideW, vh = bottom - top + 1;
  const cur = ui.cursor;
  const ox = clamp(cur.x - (vw >> 1), 0, Math.max(0, MW - vw));
  const oy = clamp(cur.y - (vh >> 1), 0, Math.max(0, MH - vh));
  const { plan, preview, last } = mapRoutes(game, ui);

  const overlay = new Map();
  if (preview) for (const [x, y] of preview) overlay.set(idx(x, y), ['+', S.gray]);
  for (const [x, y] of plan) overlay.set(idx(x, y), ['+', S.byellow]);
  if (ship.course) for (const [x, y] of ship.course.route) overlay.set(idx(x, y), ['+', S.green]);
  ship.plan.forEach((p, i) => overlay.set(idx(p.x, p.y), [String(i + 1), S.bold + S.byellow]));
  if (ship.course) ship.course.waypoints.forEach((p, i) => overlay.set(idx(p.x, p.y), [String(i + 1), S.bold + S.bgreen]));
  // Detected anomalies get a glyph over their cell; undetected ones are never drawn.
  const anom = new Map();
  for (const a of knownAnomalies(game)) anom.set(idx(a.x, a.y), a.resolved ? ['x', S.gray] : a.danger >= 3 ? ['!', S.bred] : ['?', S.byellow]);

  for (let vy = 0; vy < vh; vy++) for (let vx = 0; vx < vw; vx++) {
    const mx = ox + vx, my = oy + vy;
    let ch = ' ', sty = '';
    if (inb(mx, my)) {
      const i = idx(mx, my), t = g.tiles[i];
      const open = t === T.SPACE || t === T.ORBIT || t === T.NEBULA || t === T.ASTEROID;
      if (g.known[i]) { const p = g.pois.get(i); ch = (p && p.ch) || TILE[t].ch; sty = (p && p.st) || TILE[t].st; }
      if (overlay.has(i) && (open || !g.known[i])) [ch, sty] = overlay.get(i);
      if (!open && overlay.has(i) && /\d/.test(overlay.get(i)[0])) [ch, sty] = overlay.get(i);
      if (anom.has(i)) [ch, sty] = anom.get(i);
      if (mx === ship.x && my === ship.y) { ch = '@'; sty = S.bold + S.bcyan; }
    } else { ch = ' '; }
    if (mx === cur.x && my === cur.y) sty = S.inv + (sty || S.white);
    scr.put(vx, top + vy, ch, sty);
  }

  // side panel
  const sx = vw + 1, sw = sideW - 2;
  for (let y = top; y <= bottom; y++) scr.put(vw, y, '|', S.gray);
  let y = top;
  const line = (t, s = S.white) => { if (y <= bottom) scr.put(sx, y++, fit(t, sw), s); };
  const ci = idx(cur.x, cur.y), p = g.pois.get(ci);
  line(`CURSOR ${cur.x},${cur.y}`, S.bold + S.bwhite);
  // A detected anomaly under the cursor describes itself; otherwise the POI or the tile does.
  const a0 = anomalyAt(game, cur.x, cur.y);
  const target = a0 && game.knowledge.anomalies && game.knowledge.anomalies[a0.id] ? { kind: 'anomaly', obj: a0 }
    : p && g.known[ci] && (p.body ? { kind: 'body', obj: p.body } : p.star ? { kind: 'star', obj: p.star } : { kind: 'station', obj: p });
  if (target) targetLines(game, target, false).slice(0, 4).forEach(([t, s]) => line(t, s));
  else line(g.known[ci] ? TILE[g.tiles[ci]].name : 'Uncharted', g.known[ci] ? TILE[g.tiles[ci]].st || S.white : S.gray);
  const leg = Math.hypot(cur.x - last.x, cur.y - last.y);
  const legOk = leg <= st.range && ship.plan.length < st.waypoints && preview;
  line(`Leg ${leg.toFixed(1)}/${st.range} ${legOk ? 'OK' : ship.plan.length >= st.waypoints ? 'FULL' : 'NO'}`, legOk ? S.bgreen : S.bred);
  y++;
  line(`PLAN ${ship.plan.length}/${st.waypoints} waypoints`, S.bold + S.byellow);
  ship.plan.slice(-3).forEach((wp, k) => {
    const n = ship.plan.length - Math.min(3, ship.plan.length) + k + 1, pp = poiAt(game, wp.x, wp.y);
    line(` ${n} ${pp && g.known[idx(wp.x, wp.y)] ? pp.name : wp.x + ',' + wp.y}`);
  });
  if (plan.length) {
    const est = routeEstimate(game, ship, plan);
    line(`Route ${est.cells}c  ETA ${est.time.toFixed(0)}s`);
    line(`Fuel ${est.fuel.toFixed(0)} of ${Math.floor(ship.fuel)}`, est.fuel > ship.fuel ? S.bred : S.white);
  }
  y++;
  if (ship.course) {
    const est = routeEstimate(game, ship, ship.course.route);
    line('ACTIVE COURSE', S.bold + S.bgreen);
    line(`${est.cells} cells, ${est.time.toFixed(0)}s left`, S.green);
  }
  y = Math.max(y, bottom - 3);
  line('@ship #stn *star :orbit', S.gray);
  line('o planet O giant c moon', S.gray);
  line('% asteroids ~ nebula', S.gray);
  line('? anomaly  ! dangerous  x empty', S.gray);
}

function drawGameOver(scr, state) {
  const { game } = state, cap = captainOf(game), bw = 60, bx = (scr.w - bw) >> 1, by = (scr.h >> 1) - 4;
  for (let i = 0; i < 7; i++) scr.put(bx, by + i, ' '.repeat(bw), S.inv + S.red);
  const line = (dy, t, st = S.inv + S.red) => scr.put(bx + 2, by + dy, fit(t, bw - 4), st);
  line(1, '                     SHIP DESTROYED', S.inv + S.bold + S.red);
  line(2, `Capt. ${cap.name} was lost near ${cap.death.near}.`);
  line(3, `${cap.shipName}: ${cap.final.credits}cr, ${cap.final.surveys} unsold surveys.`);
  line(4, 'The universe remembers. A new captain can take command.');
  line(5, helpLine('over'), S.inv + S.bold + S.red);
}

// The log shows 9 lines when the terminal has room (29+ rows), down to 4 at 24 rows.
const logRows = (h) => Math.max(4, Math.min(9, h - 20));

function drawLogAndHelp(scr, state) {
  const { game } = state, n = logRows(scr.h), ly = scr.h - 2 - n;
  scr.hline(0, ly, scr.w, '-', S.gray);
  scr.put(2, ly, ' LOG ', S.gray);
  game.log.slice(-n).forEach((l, i) => scr.put(1, ly + 1 + i, fit(l.msg, scr.w - 2), l.style));
  scr.put(1, scr.h - 1, fit(helpLine(helpContext(state)), scr.w - 2), S.bcyan);
}

function helpContext(state) {
  const { game, ui } = state;
  if (ui.options) return 'options';
  if (game.over) return 'over';
  if (game.encounter) return game.encounter.done ? 'encounterdone' : 'encounter';
  if (ui.view === 'map') return 'map';
  if (ui.view === 'system') return 'system';
  if (ui.view === 'sector') return 'sector';
  if (ui.view === 'galaxy') return 'galaxy';
  if (ui.mode !== 'slots') return 'list';
  return game.ship.docked ? 'docked' : 'bridge';
}

module.exports = { logRows, newUI, drawHud, drawBridge, swapOptions, drawMap, drawLogAndHelp, drawGameOver };
