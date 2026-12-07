#!/usr/bin/env node
'use strict';
/*
 * VOIDWRIGHT - ASCII starship prototype
 *
 *   node starship.js                    main menu
 *   node starship.js --seed 42          New Universe uses galaxy 42
 *   node starship.js --data-dir <path>  keep saves and settings there
 *                                       (default: ~/.voidspace)
 *   node starship.js --selftest         headless simulation check
 *
 * You never steer directly. Open the NAV MAP, plot waypoints, engage,
 * and the ship flies the route itself. Modules decide how well it does that.
 * A save is a universe: it outlives its captains.
 * Needs a terminal of at least 80x24. No dependencies.
 */
const readline = require('readline');
const path = require('path');
const { mulberry32, E } = require('./src/util');
const { defaultDataDir } = require('./src/saves');
const { newState, processPending, tick } = require('./src/menus');
const { render } = require('./src/render');
const { handleKey } = require('./src/input');

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) return require('./test/selftest').selftest();
  if (!process.stdin.isTTY) { console.error('Run this in an interactive terminal.'); process.exit(1); }
  const si = args.indexOf('--seed'), di = args.indexOf('--data-dir');
  const seed = si >= 0 ? Number(args[si + 1]) : null;
  if (si >= 0 && !Number.isInteger(seed)) { console.error('--seed needs a whole number.'); process.exit(1); }
  if (di >= 0 && !args[di + 1]) { console.error('--data-dir needs a folder path.'); process.exit(1); }
  const state = newState({ dataDir: di >= 0 ? path.resolve(args[di + 1]) : defaultDataDir(), seed,
    rnd: mulberry32(Math.floor(Math.random() * 4294967296)) });
  const out = process.stdout;

  const cleanup = () => { out.write(E + '0m' + E + '?25h' + E + '?7h' + E + '?1049l'); try { process.stdin.setRawMode(false); } catch (_) {} };
  process.on('exit', cleanup);
  out.write(E + '?1049h' + E + '?25l' + E + '?7l' + E + '2J'); // ?7l: no auto-wrap at the right edge
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();

  const draw = () => out.write(render(state, out.columns || 80, out.rows || 24).toAnsi());
  process.stdin.on('keypress', (str, key) => {
    key = key || {};
    if (key.ctrl && key.name === 'c') process.exit(0); // emergency exit: does not save
    const r = handleKey(state, str, key);
    processPending(state);
    if (r === 'quit') process.exit(0);
    draw();
  });
  out.on('resize', () => out.write(E + '2J'));
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    tick(state, Math.min(0.2, (now - last) / 1000));
    last = now;
    draw();
  }, 50);
}

main();
