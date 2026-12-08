'use strict';
// The System listing view (key 3): the current system as an orbital tree, plus the text that
// describes one star, body or station. What is shown depends on what this captain knows.
const { S, fit } = require('./util');
const { CATALOG } = require('./catalog');
const { depositText } = require('./resources');
const { bodyKnowledge } = require('./sim');
const { knownAnomalies } = require('./anomalies');

const ZONE_LABEL = { inner: 'inner', habitable: 'habit.', outer: 'outer' };
const CONFIG = ['single star', 'binary', 'trinary', 'quaternary'];
const LIST_W = 50;

const parentName = (sys, id) => {
  const grp = sys.groups.find((gr) => gr.id === id);
  if (grp) return grp.designation;
  const b = sys.bodies.find((bd) => bd.id === id);
  return b ? b.designation : '?';
};

// The rows of the listing, in orbit order under each star group. Rows with a target can be selected.
function systemRows(game) {
  const sys = game.g.system, rows = [];
  const row = (text, style, target = null) => rows.push({ text, style, target });
  const stationsOf = (id, indent) => sys.stations.filter((s) => s.parentId === id && s.band === undefined)
    .forEach((s) => row(`${indent}station  ${s.name}`, S.bmagenta, { kind: 'station', obj: s }));
  for (const grp of sys.groups) {
    if (grp.companion) row('', '');
    for (const sid of grp.stars) {
      const st = sys.stars.find((s) => s.id === sid);
      row(`   ${fit(st.designation, 22)}${st.type}-type ${st.typeName}`, S.byellow, { kind: 'star', obj: st });
    }
    for (const b of sys.bands.filter((bb) => bb.group === grp.id)) {
      const head = `${String(b.index + 1).padStart(2, '0')} ${ZONE_LABEL[b.zone].padEnd(7)}`;
      if (b.content === 'empty') { row(`${head}-`, S.gray); continue; }
      if (b.content === 'station') {
        const s = sys.stations.find((st) => st.parentId === grp.id && st.band === b.index);
        row(`${head}station  ${s.name}`, S.bmagenta, { kind: 'station', obj: s });
        continue;
      }
      const body = sys.bodies.find((bd) => bd.id === b.bodyId);
      const known = bodyKnowledge(game, body);
      if (known === 'unknown') { row(`${head}uncharted body`, S.gray, { kind: 'body', obj: body }); continue; }
      const moons = sys.bodies.filter((m) => m.parentId === body.id);
      // srv = surveyed by this captain; 3m = three moons; R = rings (known once surveyed).
      const extra = body.kind === 'belt' ? '' : `${moons.length ? ` ${moons.length}m` : '   '}${body.rings && known === 'surveyed' ? ' R' : ''}`;
      row(`${head}${fit(body.designation, 20)}${fit(body.class, 10)}${known === 'surveyed' ? 'srv' : '   '}${extra}`,
        body.kind === 'belt' ? S.yellow : S.bgreen, { kind: 'body', obj: body });
      for (const m of moons) {
        const mk = bodyKnowledge(game, m);
        if (mk === 'unknown') row('             uncharted body', S.gray, { kind: 'body', obj: m });
        else row(`             ${fit(m.designation, 20)}${fit(m.class, 9)}${mk === 'surveyed' ? 'srv' : ''}`, S.green, { kind: 'body', obj: m });
      }
      stationsOf(body.id, '             ');
      for (const m of moons) stationsOf(m.id, '               ');
    }
  }
  // The detected anomalies of this system, in the order found; undetected ones are not listed.
  const found = knownAnomalies(game);
  if (found.length) {
    row('', '');
    row('ANOMALIES', S.bold + S.byellow);
    for (const a of found) row(`  ${fit(a.name, 26)}danger ${a.danger}  ${a.resolved ? 'resolved' : 'detected'}`,
      a.resolved ? S.gray : a.danger >= 3 ? S.bred : S.byellow, { kind: 'anomaly', obj: a });
  }
  return rows;
}

// Lines ([text, style]) describing one target. full = the long form used by the listing.
function targetLines(game, target, full) {
  const sys = game.g.system, out = [], o = target.obj;
  const add = (t, s = S.white) => out.push([t, s]);
  if (target.kind === 'star') {
    add(o.designation, S.bold + S.byellow);
    add(`${o.type}-type ${o.typeName}`);
    add(`${o.tempK}K, luminosity ${o.luminosity}`, S.gray);
    if (full) { add(`Size ${o.size}, age ${o.ageGyr} Gyr`, S.gray); add(`${o.stability}, ${o.role}`, S.gray); }
    return out;
  }
  if (target.kind === 'station') {
    add(o.name, S.bold + S.bmagenta);
    add(`Orbits ${parentName(sys, o.parentId)}`, S.gray);
    if (full) { add('Market:', S.bcyan); for (const it of o.shop) add(` ${CATALOG[it.id].name} Mk${it.level}`); if (!o.shop.length) add(' sold out', S.gray); }
    return out;
  }
  if (target.kind === 'anomaly') {
    add(o.name, S.bold + S.bwhite);
    add(`${o.category}, danger ${o.danger}`);
    const near = o.nearId ? sys.bodies.find((b) => b.id === o.nearId) : null;
    add(`Near ${near ? near.designation : 'open space'}`, S.gray);
    const by = o.resolved ? game.universe.registry.find((c) => c.id === o.resolved.by) : null;
    add(o.resolved ? `resolved by Capt. ${by ? by.name : 'unknown'}` : 'detected', o.resolved ? S.gray : S.bcyan);
    return out;
  }
  const known = bodyKnowledge(game, o);
  if (known === 'unknown') { add('Uncharted body', S.gray); add('Fly closer to detect it.', S.gray); return out; }
  add(o.designation, S.bold + S.bwhite);
  const band = o.band === null ? null : sys.bands.find((b) => b.group === o.parentId && b.index === o.band) || sys.bands.find((b) => b.bodyId === o.id);
  add(`${o.kind === 'belt' ? 'Asteroid belt' : o.kind === 'moon' ? `${o.class} moon` : o.class}`, S.bgreen);
  add(o.kind === 'moon' ? `Orbits ${parentName(sys, o.parentId)}` : `Orbit ${band ? band.index + 1 : '?'}, ${o.zone} zone, ${band ? band.au : '?'} AU`, S.gray);
  if (full && o.kind === 'planet') add(`Parent ${parentName(sys, o.parentId)}`, S.gray);
  if (known !== 'surveyed') {
    const first = game.universe.world.surveyed[o.id];
    add(first ? 'Not surveyed (data already sold)' : `Not surveyed (data ${o.surveyValue}cr)`, S.byellow);
    return out;
  }
  if (o.kind !== 'belt') {
    add(`${o.size}, ${o.gravity}g, ${o.tempC}C${o.ice ? ', ice' : ''}${o.rings ? ', rings' : ''}`);
    if (full) {
      add(`Air: ${o.atmosphere}`);
      add(`Hazards: ${o.hazards.join(', ') || 'none'}`);
      add(`Life: ${o.biology}`);
    }
  }
  if (full) { add('Deposits:', S.bcyan); for (const d of o.deposits) add(` ${depositText(d)}`); }
  else add(`${o.deposits.length} deposit(s) charted`, S.bcyan);
  return out;
}

const selectable = (rows) => rows.map((r, i) => (r.target ? i : -1)).filter((i) => i >= 0);

function drawSystem(scr, game, ui, top, bottom) {
  const sys = game.g.system, rows = systemRows(game), sel = selectable(rows);
  const cur = sel[Math.min(ui.sysSel, sel.length - 1)];
  const stars = sys.stars.length;
  scr.put(1, top, fit(`${sys.name.toUpperCase()}  (${CONFIG[stars - 1]}, ${sys.bodies.length} bodies, ${sys.stations.length} stations)`, LIST_W), S.bold + S.bwhite);
  const vh = bottom - top;
  const first = Math.max(0, Math.min(cur - (vh >> 1), rows.length - vh));
  for (let k = 0; k < vh && first + k < rows.length; k++) {
    const r = rows[first + k], on = first + k === cur;
    scr.put(0, top + 1 + k, on ? '>' : ' ', S.bcyan);
    scr.put(1, top + 1 + k, fit(r.text, LIST_W - 1), (on ? S.inv : '') + r.style);
  }
  if (first > 0) scr.put(LIST_W - 3, top + 1, '^^', S.gray);
  if (first + vh < rows.length) scr.put(LIST_W - 3, bottom, 'vv', S.gray);
  for (let y = top; y <= bottom; y++) scr.put(LIST_W + 1, y, '|', S.gray);
  const px = LIST_W + 3, pw = scr.w - px - 1;
  if (cur === undefined) return;
  targetLines(game, rows[cur].target, true).slice(0, bottom - top + 1).forEach(([t, s], i) => scr.put(px, top + i, fit(t, pw), s));
}

// The listing's selection, clamped (rows change as the captain learns more).
function moveSystemSel(game, ui, delta) {
  const n = selectable(systemRows(game)).length;
  ui.sysSel = Math.max(0, Math.min(n - 1, ui.sysSel + delta));
}

function selectedTarget(game, ui) {
  const rows = systemRows(game), sel = selectable(rows);
  const i = sel[Math.min(ui.sysSel, sel.length - 1)];
  return i === undefined ? null : rows[i].target;
}

module.exports = { systemRows, targetLines, drawSystem, moveSystemSel, selectedTarget };
