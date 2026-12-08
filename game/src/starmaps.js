'use strict';
// The Sector map (key 4: the systems of one sector, jump targets) and the Galaxy map (key 5:
// every sector, territory and regions). Both show only what this captain knows. Every mark
// is a character, so nothing relies on colour alone.
const { S, fit } = require('./util');
const { RESOURCES } = require('./resources');
const { findSector, findFaction } = require('./world');
const { sectorState, systemState } = require('./sim');
const { jumpInfo } = require('./travel');
const { anomalyCounts } = require('./anomalies');

const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STATE_MARK = { contested: '=', unclaimed: '-', neutral: 'n', abandoned: 'x' };
const charted = (st) => st === 'charted' || st === 'explored';
// '+' on the Sector map: drive, range and fuel allow the jump (docking or a course aside).
const inRange = (game, id) => { const i = jumpInfo(game, id); return i.ok || /^(Undock|All stop)/.test(i.reason); };

function ownerText(gal, o) {
  const f = o.owner ? findFaction(gal, o.owner) : null;
  const what = { controlled: 'controlled', hostile: 'hostile territory', contested: 'contested', neutral: 'neutral', unclaimed: 'unclaimed', abandoned: 'abandoned' }[o.state];
  if (o.state === 'contested' && o.contestedBy) return `${f ? f.name : '?'} vs ${findFaction(gal, o.contestedBy).name}`;
  return f ? `${f.name} (${f.letter}), ${what}` : what;
}
const ownerMark = (gal, o) => STATE_MARK[o.state] || (o.owner ? findFaction(gal, o.owner).letter : '-');

// --- Sector map --------------------------------------------------------------------------
function sectorSystemAt(sec, x, y) { return sec.systems.find((s) => s.gx === x && s.gy === y) || null; }

function drawSector(scr, game, ui, top, bottom) {
  const gal = game.universe.world.galaxy, sec = findSector(gal, ui.mapSector), known = sectorState(game, sec.id);
  const grid = gal.sectorGrid, cur = ui.secCur;
  scr.put(1, top, fit(`SECTOR ${sec.id}  ${sec.name}` + (charted(known) ? `  ${sec.classification}${sec.secondary ? ' / ' + sec.secondary : ''}  danger ${sec.danger}` : '  (uncharted)'), 78), S.bold + S.bwhite);
  const x0 = 1, y0 = top + 1;
  scr.put(x0, y0, '    ' + [...Array(grid.w)].map((_, i) => `  ${COLS[i]}  `).join(''), S.gray);
  for (let gy = 0; gy < grid.h; gy++) {
    const ly = y0 + 1 + gy * 2;
    scr.put(x0 + 3, ly, '+' + '----+'.repeat(grid.w), S.gray);
    scr.put(x0, ly + 1, String(gy + 1).padStart(2), S.gray);
    for (let gx = 0; gx < grid.w; gx++) {
      const sys = charted(known) ? sectorSystemAt(sec, gx, gy) : null;
      let cell = charted(known) ? ' .  ' : '    ', sty = S.gray;
      if (sys) {
        const here = sys.id === game.systemId, st = systemState(game, sys);
        cell = ` ${here ? '@' : st === 'explored' || st === 'surveyed' ? '*' : 's'}${ownerMark(gal, sys)}${inRange(game, sys.id) ? '+' : ' '}`;
        sty = here ? S.bold + S.bcyan : sys.state === 'hostile' ? S.bred : S.bwhite;
      }
      scr.put(x0 + 3 + gx * 5, ly + 1, '|', S.gray);
      scr.put(x0 + 4 + gx * 5, ly + 1, cell, (gx === cur.x && gy === cur.y ? S.inv : '') + sty);
    }
    scr.put(x0 + 3 + grid.w * 5, ly + 1, '|', S.gray);
  }
  const gEnd = y0 + 1 + grid.h * 2;
  scr.put(x0 + 3, gEnd, '+' + '----+'.repeat(grid.w), S.gray);
  scr.put(1, Math.min(bottom - 1, gEnd + 1), '@ you  * visited  s known  + in jump range', S.gray);
  scr.put(1, Math.min(bottom, gEnd + 2), 'A-Z owner  = contested  - unclaimed  n neutral  x abandoned', S.gray);

  // side panel: the system under the cursor
  const px = x0 + 6 + grid.w * 5, pw = scr.w - px - 1;
  let y = top + 1;
  const line = (t, s = S.white) => { if (y <= bottom - 2) scr.put(px, y++, fit(t, pw), s); };
  if (!charted(known)) { line('Sector not charted.', S.gray); line('Fly here, or buy sector', S.gray); line('charts at a station.', S.gray); return; }
  line(`Owner: ${ownerText(gal, sec)}`, S.gray);
  y++;
  const sys = sectorSystemAt(sec, cur.x, cur.y);
  if (!sys) { line(`${COLS[cur.x]}${cur.y + 1}: empty space`, S.gray); return; }
  const st = systemState(game, sys);
  line(`${sys.name}  (${sys.id})`, S.bold + S.bwhite);
  if (sys.generated && (st === 'explored' || st === 'surveyed')) {
    line(`${sys.stars.length} star(s): ${sys.stars.map((s) => s.type).join(' ')}`);
    line(`${sys.bodies.length} bodies, ${sys.stations.length} station(s)`);
    const ac = anomalyCounts(game, sys);
    line(`Anomalies: ${ac.known} known, ${ac.resolved} resolved`, S.gray);
  } else line('Stars unknown until visited', S.gray);
  line(ownerText(gal, sys), sys.state === 'hostile' ? S.bred : S.white);
  line(`Knowledge: ${st}`, S.gray);
  y++;
  const info = jumpInfo(game, sys.id);
  if (sys.id === game.systemId) { line('You are here.', S.bcyan); return; }
  line(`Distance ${info.dist}  cost ${info.cost} SF`);
  if (info.ok) { line('REACHABLE', S.bold + S.bgreen); line('Enter: jump', S.bgreen); } else line(info.reason, S.bred);
}

// --- Galaxy map --------------------------------------------------------------------------
function featureMark(sec) {
  if (sec.state === 'contested') return '=';
  if (sec.danger >= 4) return '!';
  const c = [sec.classification, sec.secondary];
  if (c.includes('Resource-Rich') || c.includes('Mining')) return '$';
  if (c.includes('Ancient Ruins')) return 'R';
  if (c.includes('Nebula')) return '~';
  if (c.includes('Dead Zone')) return 'x';
  return ' ';
}

function galaxyCell(game, sec) {
  const gal = game.universe.world.galaxy, st = sectorState(game, sec.id), here = game.systemId.split('.')[0] === sec.id;
  if (here) return [`@${charted(st) ? featureMark(sec) : ' '}`, S.bold + S.bcyan];
  if (st === 'unknown') return ['. ', S.gray];
  if (st === 'detected') return ['? ', S.gray];
  const f = sec.owner ? findFaction(gal, sec.owner) : null;
  return [`${f ? f.letter : '-'}${featureMark(sec)}`, f && !f.lawful ? S.bred : st === 'explored' ? S.bwhite : S.white];
}

function drawGalaxy(scr, game, ui, top, bottom) {
  const gal = game.universe.world.galaxy, { w, h } = gal.size, cur = ui.galCur, compact = w > 5;
  scr.put(1, top, fit(`GALAXY  ${gal.name}  ${w} x ${h} sectors  ${gal.factions.length} factions`, 60), S.bold + S.bwhite);
  const cw = compact ? 3 : 4, x0 = 4, rowsAvail = bottom - top - 4;
  const visRows = compact ? Math.min(h, rowsAvail) : h;
  const first = compact ? Math.max(0, Math.min(cur.y - (visRows >> 1), h - visRows)) : 0;
  scr.put(x0, top + 1, [...Array(w)].map((_, i) => (compact ? ` ${COLS[i]} ` : `  ${COLS[i]} `)).join(''), S.gray);
  let y = top + 2;
  for (let r = first; r < first + visRows; r++) {
    if (!compact) scr.put(x0, y++, '+' + '---+'.repeat(w), S.gray);
    scr.put(0, y, String(r + 1).padStart(3), S.gray);
    for (let c = 0; c < w; c++) {
      const sec = gal.sectors[r * w + c], [txt, sty] = galaxyCell(game, sec), sel = c === cur.x && r === cur.y;
      if (!compact) scr.put(x0 + c * cw, y, '|', S.gray);
      scr.put(x0 + c * cw + (compact ? 0 : 1), y, compact ? `${txt} ` : `${txt} `, (sel ? S.inv : '') + sty);
    }
    if (!compact) scr.put(x0 + w * cw, y, '|', S.gray);
    y++;
  }
  if (!compact) scr.put(x0, y++, '+' + '---+'.repeat(w), S.gray);
  if (compact && first > 0) scr.put(x0 + w * cw + 1, top + 2, '^', S.gray);
  if (compact && first + visRows < h) scr.put(x0 + w * cw + 1, y - 1, 'v', S.gray);
  scr.put(1, bottom - 1, '@ you  . unknown  ? detected  A-Z owner  - unclaimed', S.gray);
  scr.put(1, bottom, '= contested  ! dangerous  $ resources  R ruins  ~ nebula  x dead zone', S.gray);

  const px = x0 + w * cw + 3, pw = scr.w - px - 1, sec = gal.sectors[cur.y * w + cur.x], st = sectorState(game, sec.id);
  let ly = top + 1;
  const line = (t, s = S.white) => { if (ly <= bottom - 2) scr.put(px, ly++, fit(t, pw), s); };
  line(`${sec.id}  ${st === 'unknown' ? 'unknown sector' : sec.name}`, S.bold + S.bwhite);
  if (!charted(st)) { line(st === 'detected' ? 'Detected, not charted.' : 'Nothing known.', S.gray); line('Buy charts at a station,', S.gray); line('or jump there.', S.gray); return; }
  line(`${sec.classification}${sec.secondary ? ' / ' + sec.secondary : ''}`);
  line(ownerText(gal, sec), sec.state === 'contested' ? S.byellow : S.white);
  line(`Danger ${sec.danger}  systems ${sec.systems.length}`);
  const rich = Object.entries(sec.profile).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => RESOURCES[k].name);
  line(rich.length ? `Rich in: ${rich.join(', ')}` : 'No special resources', S.gray);
  line(`Knowledge: ${st}`, S.gray);
  ly++;
  line('Enter: open sector map', S.bcyan);
}

module.exports = { drawSector, drawGalaxy, sectorSystemAt };
