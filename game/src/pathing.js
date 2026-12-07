'use strict';
// Navigation: A* routes over the galaxy grid, route chaining and estimates.
const path = require('path');
const { SQ2 } = require('./util');
const { shipStats } = require('./catalog');
const { MW, MH, T, inb, idx } = require('./galaxy');

// A* over 8 directions. "Smart" nav weighs hazards; basic nav treats every cell the same.
function astar(g, sx, sy, tx, ty, smart) {
  if (!inb(tx, ty) || g.tiles[idx(tx, ty)] === T.STAR) return null;
  const N = MW * MH, gs = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1, r = l + 1; let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m;
      }
    }
    return top;
  };
  const h = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy); };
  const cost = (i) => {
    if (!smart) return 1;
    if (!g.known[i]) return 1.2;
    const t = g.tiles[i];
    return t === T.ASTEROID ? 8 : t === T.NEBULA ? 2.5 : 1;
  };
  const s = idx(sx, sy), t = idx(tx, ty);
  gs[s] = 0; push(h(sx, sy), s);
  while (heap.length) {
    const [, cur] = pop();
    if (closed[cur]) continue;
    if (cur === t) break;
    closed[cur] = 1;
    const cx = cur % MW, cy = (cur / MW) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (!inb(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (closed[ni] || g.tiles[ni] === T.STAR) continue;
      const ng = gs[cur] + (dx && dy ? SQ2 : 1) * cost(ni);
      if (ng < gs[ni]) { gs[ni] = ng; from[ni] = cur; push(ng + h(nx, ny), ni); }
    }
  }
  if (gs[t] === Infinity) return null;
  const path = [];
  for (let c = t; c !== s; c = from[c]) path.push([c % MW, (c / MW) | 0]);
  return path.reverse();
}

function planRoute(game, start, points) {
  const st = shipStats(game.ship);
  let route = [], cur = start;
  for (const p of points) {
    const leg = astar(game.g, cur.x, cur.y, p.x, p.y, st.smart);
    if (!leg) return null;
    route = route.concat(leg);
    cur = p;
  }
  return route;
}

function routeEstimate(game, start, route) {
  const st = shipStats(game.ship);
  let fuel = 0, time = 0, px = start.x, py = start.y;
  for (const [x, y] of route) {
    const d = x !== px && y !== py ? SQ2 : 1;
    fuel += d * st.fuelPerCell;
    time += st.speed > 0 ? d / (st.speed * (game.g.tiles[idx(px, py)] === T.NEBULA ? 0.6 : 1)) : Infinity;
    px = x; py = y;
  }
  return { fuel, time, cells: route.length };
}

module.exports = { astar, planRoute, routeEstimate };
