'use strict';
// The encounter window (VS-003 Part 3): a box over the game with the anomaly name and its danger,
// the turn and a hull bar, the scene text wrapped, the newest '> ...' results and the numbered
// choices with their skill and chance. It only reads encounterView() and fits an 80 x 24 screen.
const { clamp, S, fit } = require('./util');
const { encounterView } = require('./anomalies');

const MAX_W = 78;       // the widest the window gets, so 80 columns keep a margin
const MAX_RESULTS = 3;  // newest result lines shown above the choices
const HULL_BAR = 10;

// What the window says once the encounter is over.
const OUTCOME = {
  resolved: 'The anomaly is resolved. The salvage is aboard.',
  left: 'You pull away. Nothing here was resolved.',
  escaped: 'You broke away. The anomaly is not resolved.',
};

// Words split into lines no wider than w; the caller clips any single long word.
function wrap(text, w) {
  const lines = [];
  let cur = '';
  for (const word of String(text).split(/\s+/)) {
    if (!word) continue;
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= w) cur += ' ' + word;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

// The hull bar of the turn row: HULL [######--] 74/100.
function hullText(v) {
  const filled = Math.round(clamp(v.hull / v.maxHull, 0, 1) * HULL_BAR);
  return `HULL [${'#'.repeat(filled)}${'-'.repeat(HULL_BAR - filled)}] ${v.hull}/${v.maxHull}`;
}

// The top border, '+-- NAME ------- danger 3 --+', with a name too long for the box shortened.
function topBorder(v, bw) {
  const tail = ` danger ${v.danger} --+`;
  const head = fit(`-- ${v.title} `, Math.max(1, bw - 1 - tail.length));
  return '+' + head + '-'.repeat(Math.max(0, bw - 1 - head.length - tail.length)) + tail;
}

// One row inside the box: text on the left, an optional right-aligned label (hull or chance).
function drawRow(scr, x, y, row, bw) {
  scr.put(x + 1, y, ' '.repeat(bw - 2), S.white); // the window covers the game behind it
  const room = Math.max(0, bw - 4 - (row.right ? row.right.length + 1 : 0));
  scr.put(x + 2, y, fit(row.text, room), row.dim ? S.gray : S.white);
  if (row.right) scr.put(x + bw - 1 - row.right.length, y, row.right, S.bcyan);
}

// The rows inside the box, in display order. A screen that is too short loses rows from the
// middle: whole result lines first, then the last lines of the scene text.
function insideRows(v, iw, max) {
  const tail = v.done
    ? [{ text: OUTCOME[v.outcome] || v.outcome }, { text: '' }, { text: 'Press any key', dim: true }]
    : v.choices.map((c, i) => ({ text: `${i + 1}  ${c.label}`, right: c.skill ? `${c.skill}  ${c.chance}%` : '' }));
  const space = (n) => max - 3 - (n ? n + 1 : 0) - tail.length;
  let n = Math.min(v.lines.length, MAX_RESULTS);
  while (n > 0 && space(n) < 2) n--;
  const text = wrap(v.text, iw);
  while (text.length > space(n) && text.length > 1) text.pop();
  const rows = [{ text: `Turn ${v.turn}`, right: hullText(v) }, { text: '' }];
  for (const t of text) rows.push({ text: t });
  rows.push({ text: '' });
  for (const l of v.lines.slice(-n)) rows.push({ text: l, dim: true });
  if (n) rows.push({ text: '' });
  return rows.concat(tail);
}

// Draw the window, centred on the screen.
function drawEncounter(scr, game) {
  const v = encounterView(game);
  if (!v) return;
  const bw = Math.min(scr.w - 2, MAX_W);
  const body = insideRows(v, bw - 4, Math.max(3, scr.h - 3)).slice(0, Math.max(1, scr.h - 3));
  const x = (scr.w - bw) >> 1, y = Math.max(0, (scr.h - (body.length + 2)) >> 1);
  scr.put(x, y, topBorder(v, bw), S.bcyan);
  body.forEach((row, i) => drawRow(scr, x, y + 1 + i, row, bw));
  scr.put(x, y + body.length + 1, '+' + '-'.repeat(bw - 2) + '+', S.bcyan);
}

module.exports = { drawEncounter };