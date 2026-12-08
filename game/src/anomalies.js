'use strict';
// The encounter engine (VS-003 Part 3): ship skills from the loadout, seeded checks whose shown
// chance equals the real success rate, scene scripts from encounters.js, fights, loot and the
// resolved history. Game time is frozen while game.encounter is set (sim.update returns early).
const { mulberry32, clamp, S } = require('./util');
const { MATERIALS_HOLD, CATALOG, shipStats } = require('./catalog');
const { RESOURCES } = require('./resources');
const { findSector } = require('./world');
const { chartSector, captainLost, captainOf, history, log } = require('./sim');
const { SCRIPTS, FIGHT } = require('./encounters');

const round1 = (v) => Math.round(v * 10) / 10;
const scriptOf = (game, enc) => SCRIPTS[anomalyOf(game, enc).category];
const sceneOf = (game, enc) => scriptOf(game, enc).scenes[enc.scene];

// The four ship skills from the current loadout (shipStats ignores powered-off modules).
// spare = surplus power; Engineering and Combat both feed on it, Combat also on absorb.
function skills(ship) {
  const st = shipStats(ship), spare = Math.max(0, st.powerOut - st.powerUse);
  return { Piloting: st.speed * 4 + (st.smart ? 10 : 0), Sensors: st.radius * 3,
    Engineering: 15 + 3 * spare, Combat: 4 * spare + 40 * st.absorb };
}

const anomalyOf = (game, enc) => game.g.system.anomalies.find((a) => a.id === enc.anomalyId);
const totalAbsorb = (game, enc) => Math.min(0.9, shipStats(game.ship).absorb + enc.absorbBonus);

// The anomaly the ship sits on, or null.
function anomalyAt(game, x, y) {
  return (game.g.system.anomalies || []).find((a) => a.x === x && a.y === y) || null;
}

// This system's anomalies the captain has detected, in the order they were found.
function knownAnomalies(game) {
  return Object.keys(game.knowledge.anomalies || {})
    .map((id) => (game.g.system.anomalies || []).find((a) => a.id === id)).filter(Boolean);
}

// How many of one system's anomalies this captain has detected, and how many are resolved
// (anomaly ids are unique per system, so knowledge works across systems). For the Sector map.
function anomalyCounts(game, sys) {
  const known = game.knowledge.anomalies || {};
  const list = (sys.anomalies || []).filter((a) => known[a.id]);
  return { known: list.length, resolved: list.filter((a) => a.resolved).length };
}

// The choices on show this turn: fight choices while an enemy lives, else the scene's, with
// used once-choices gone.
function visibleChoices(game, enc) {
  if (enc.enemy) return FIGHT.filter((c) => !c.once || !enc.used[c.label]);
  return sceneOf(game, enc).choices.filter((c) => !c.once || !enc.used[c.label]);
}

// One function computes difficulty, the shown chance and the pass test, so the window's % is
// always the real rate: base + 8 x danger + scene mods for set flags, -15 once 'scanned'.
// Combat checks also get the encounter's +absorb from Divert power, x40.
function checkInfo(game, enc, choice) {
  if (!choice.check) return { skill: null, difficulty: null, chance: null, pass: () => true };
  const a = anomalyOf(game, enc), mods = sceneOf(game, enc).mods || {};
  let difficulty = choice.check.difficulty + 8 * a.danger, skill = skills(game.ship)[choice.check.skill];
  if (choice.check.skill === 'Combat') skill += 40 * enc.absorbBonus;
  for (const f of Object.keys(mods)) if (enc.flags[f]) difficulty += mods[f].difficulty;
  if (enc.flags.scanned) difficulty -= 15;
  const chance = clamp(101 + skill - difficulty, 0, 100);
  return { skill: choice.check.skill, difficulty, chance, pass: (roll) => roll + skill >= difficulty };
}

// Why I cannot start an encounter here, in the brief's order: docked, flying, no detected
// anomaly, or one already resolved by someone.
function investigateInfo(game) {
  const ship = game.ship;
  if (ship.docked) return { ok: false, reason: 'Undock first.' };
  if (ship.course) return { ok: false, reason: 'All stop first.' };
  const a = anomalyAt(game, ship.x, ship.y);
  if (!a || !game.knowledge.anomalies || !game.knowledge.anomalies[a.id]) return { ok: false, reason: 'No anomaly here.' };
  if (a.resolved) {
    const by = game.universe.registry.find((c) => c.id === a.resolved.by);
    return { ok: false, reason: `Already resolved by Capt. ${by ? by.name : 'unknown'}.` };
  }
  return { ok: true, reason: null, anomaly: a };
}

// Open the encounter window state for the anomaly under the ship (step 4 calls this on I).
function startEncounter(game) {
  const info = investigateInfo(game);
  if (!info.ok) { log(game, info.reason, S.byellow); return null; }
  game.encounter = { anomalyId: info.anomaly.id, scene: 'S1', turn: 1, flags: {}, used: {},
    enemy: null, lines: [], absorbBonus: 0, evade: false, done: false, outcome: null };
  return game.encounter;
}

// Hull damage from a result or the enemy; 0 hull ends the captain and closes the window.
function applyDamage(game, enc, amount, cause) {
  const a = anomalyOf(game, enc);
  game.ship.hull = Math.max(0, round1(game.ship.hull - amount));
  enc.lines.push(`> Hull -${amount} (${game.ship.hull}/${game.ship.maxHull}).`);
  log(game, `Hull ${game.ship.hull}/${game.ship.maxHull}.`, S.byellow);
  if (game.ship.hull > 0) return;
  captainLost(game, `${cause} at ${a.name}`);
  game.encounter = null;
}

// The enemy's turn: hits on a seeded draw under 0.6 (0.3 after a successful evade), for
// attack x (1 - absorb), halved after an evade. A kill ends the captain and the window.
function enemyAttack(game, enc, rng) {
  const e = enc.enemy, evade = enc.evade;
  const hit = rng() < (evade ? 0.3 : 0.6);
  if (!hit) { enc.lines.push('> The ' + e.name + "'s shot misses."); return; }
  const dmg = round1(e.attack * (1 - totalAbsorb(game, enc)) * (evade ? 0.5 : 1));
  enc.lines.push(`> The ${e.name} hits you for ${dmg}.`);
  applyDamage(game, enc, dmg, `Destroyed by the ${e.name}`);
  enc.evade = false;
}

// Run one result: log, flag, damage, goto, fight, chance sub-roll, trap branch, drive
// damage, loot and end. Chance rolls come from the same rng as the check that led here. The
// damage multiplier comes from the scene the choice was made in, and a result stops once the
// captain dies mid-result (no loot or resolve for a dead captain).
function applyResult(game, enc, res, rng) {
  if (!res) return;
  const a = anomalyOf(game, enc);
  const mods = sceneOf(game, enc).mods || {};
  let mult = 1;
  for (const f of Object.keys(mods)) if (enc.flags[f]) mult *= mods[f].damageMult;
  if (res.log) enc.lines.push('> ' + res.log);
  if (res.flag) enc.flags[res.flag] = true;
  if (res.goto) enc.scene = res.goto;
  if (res.fight) {
    enc.enemy = { name: res.fight, hits: 1 + Math.ceil(a.danger / 2), attack: 5 + 4 * a.danger };
    enc.evade = false;
  }
  if (res.chance && rng() < res.chance.p) applyResult(game, enc, res.chance.then, rng);
  if (res.ifTrap) applyResult(game, enc, a.trap ? res.ifTrap.yes : res.ifTrap.no, rng);
  if (res.freeAttack && enc.enemy) enemyAttack(game, enc, rng);
  if (res.drive && game.ship.slots.shift && !game.ship.slots.shift.damaged) game.ship.slots.shift.damaged = true;
  if (res.damage) {
    const unit = (4 + 3 * a.danger) * (1 - totalAbsorb(game, enc));
    applyDamage(game, enc, round1(res.damage * unit * mult), 'Hull breach');
    if (game.over || !game.encounter) return;
  }
  if (res.loot) doLoot(game, enc, res.loot, res.extraData || 0);
  if (res.end) { enc.done = true; enc.outcome = res.end; if (res.end === 'resolved') resolveAnomaly(game, enc); }
  // Loot without a fight ends the encounter too; the window then says it was resolved.
  if (res.loot && !enc.enemy) { enc.done = true; if (!enc.outcome) enc.outcome = 'resolved'; }
}

// One player turn in a fight: the chosen act, then the enemy's attack unless the fight
// ended (win, escape or death).
function fightTurn(game, enc, choice, rng, rollFn, n) {
  const info = checkInfo(game, enc, choice);
  const draw = rng();
  const roll = rollFn ? rollFn(n) : 1 + Math.floor(draw * 100);
  const pass = info.pass(roll);
  const e = enc.enemy;
  if (choice.act === 'hit') {
    if (!pass) enc.lines.push('> Your shot goes wide.');
    else if (--e.hits > 0) enc.lines.push(`> Direct hit. The ${e.name} takes it.`);
    else { enc.lines.push(`> The ${e.name} is destroyed!`); enc.enemy = null; applyResult(game, enc, scriptOf(game, enc).winResult, rng); return; }
  } else if (choice.act === 'evade') {
    enc.evade = pass;
    enc.lines.push(pass ? '> You slide aside - their next shot is less likely and glancing.' : '> The manoeuvre fails.');
  } else if (choice.act === 'divert') {
    if (pass) { enc.absorbBonus = Math.min(0.9, enc.absorbBonus + 0.2); enc.lines.push('> Power to shields: absorb up.'); }
    else enc.lines.push('> The divert fails.');
  } else if (choice.act === 'escape') {
    if (pass) { enc.lines.push('> You break away.'); enc.done = true; enc.outcome = 'escaped'; enc.enemy = null; return; }
    enc.lines.push('> You cannot shake them.');
  }
  enemyAttack(game, enc, rng);
}

// Apply choice n (1-based) of the choices on show. rollFn forces the check roll in tests;
// every other draw (enemy hits, sub-chances) follows from the same seeded rng.
function choose(game, n, rollFn) {
  const enc = game.encounter;
  if (!enc || enc.done) return;
  const choices = visibleChoices(game, enc);
  const choice = choices[n - 1];
  if (!choice) return;
  const a = anomalyOf(game, enc);
  const rng = mulberry32((a.seed ^ game.captainId * 7919 ^ enc.turn * 104729 ^ n * 31) >>> 0);
  if (choice.once) enc.used[choice.label] = true;
  if (enc.enemy) fightTurn(game, enc, choice, rng, rollFn, n);
  else {
    const info = checkInfo(game, enc, choice);
    const draw = rng();
    const roll = rollFn ? rollFn(n) : 1 + Math.floor(draw * 100);
    const pass = choice.check ? info.pass(roll) : true;
    applyResult(game, enc, pass ? choice.onSuccess : choice.onFail, rng);
  }
  if (game.encounter) enc.turn++;
}

// Mark the anomaly resolved for every captain: the history entry and the save request. Loot
// and end: 'resolved' both go through here, and never write the history twice.
function resolveAnomaly(game, enc) {
  const a = anomalyOf(game, enc);
  if (a.resolved) return;
  a.resolved = { by: game.captainId, time: game.universe.time };
  history(game.universe, 'salvage', `Capt. ${captainOf(game).name} salvaged ${a.name} in ${findSector(game.universe.world.galaxy, game.systemId).name}.`, game.captainId);
  game.pending.dockSave = true;
}

// Log a summary over as many lines as it needs, breaking at commas, so no part is cut off.
function logSummary(game, text, style) {
  let cur = '';
  for (const part of String(text).split(', ')) {
    if (cur && cur.length + 2 + part.length > 76) { log(game, `${cur}.`, style); cur = part; }
    else cur = cur ? `${cur}, ${part}` : part;
  }
  if (cur) log(game, `${cur}.`, style);
}

// The reward in words: only the parts really gained, modules by name and mark, the same ones
// alike counted once ('2 Ion Drive Mk1').
function lootParts(r, half, data, gotFuel, gained, mods) {
  const parts = [`${half ? Math.floor(r.credits / 2) : r.credits}cr`];
  if (data > 0) parts.push(`${data} data`);
  if (gotFuel > 0) parts.push(`${gotFuel} Shift Fuel`);
  parts.push(...gained);
  const names = {};
  for (const m of mods) {
    const k = `${CATALOG[m.id].name} Mk${m.level}`;
    names[k] = (names[k] || 0) + 1;
  }
  for (const k of Object.keys(names)) parts.push(names[k] > 1 ? `${names[k]} ${k}` : k);
  if (r.charts) parts.push('charts of nearby sectors');
  return parts;
}

// Grant the anomaly's stored reward ('all', or 'half' with every amount floored, keeping every
// other module - indices 0, 2, 4, ...). Anything that does not fit is lost and the log says so.
function doLoot(game, enc, mode, extraData) {
  const a = anomalyOf(game, enc), ship = game.ship, r = a.reward, half = mode === 'half', lost = [];
  const st = shipStats(ship);
  ship.credits += half ? Math.floor(r.credits / 2) : r.credits;
  const data = Math.floor(r.data * (half ? 0.5 : 1) * (1 + extraData));
  if (data > 0) { ship.surveyValue += data; ship.surveys++; }
  const wantFuel = half ? Math.floor(r.shiftFuel / 2) : r.shiftFuel;
  const gotFuel = Math.min(wantFuel, Math.max(0, st.shiftCap - ship.shiftFuel));
  ship.shiftFuel += gotFuel;
  if (gotFuel < wantFuel) lost.push(`${wantFuel - gotFuel} Shift Fuel (tank full)`);
  let held = Object.values(ship.materials).reduce((s, v) => s + v, 0);
  let matLost = 0;
  const gained = [];
  for (const id of Object.keys(r.materials)) {
    const add = half ? Math.floor(r.materials[id] / 2) : r.materials[id];
    const room = Math.max(0, MATERIALS_HOLD - held - matLost);
    const got = Math.min(add, room);
    if (got > 0) { ship.materials[id] = (ship.materials[id] || 0) + got; gained.push(`${got} ${RESOURCES[id].name}`); }
    matLost += add - got;
  }
  if (matLost > 0) lost.push(`${matLost} unit${matLost === 1 ? '' : 's'} of materials (hold full)`);
  const mods = half ? r.modules.filter((_, i) => i % 2 === 0) : r.modules;
  for (const m of mods) ship.cargo.push({ id: m.id, level: m.level, on: true });
  if (mods.length < r.modules.length) lost.push(`${r.modules.length - mods.length} module(s) (damaged in the breach)`);
  if (r.charts) {
    const gal = game.universe.world.galaxy, here = findSector(gal, game.systemId);
    for (const s of gal.sectors) if (Math.max(Math.abs(s.x - here.x), Math.abs(s.y - here.y)) <= 2) chartSector(game, s.id);
  }
  const got = lootParts(r, half, data, gotFuel, gained, mods);
  const summary = `Salvage aboard: ${got.join(', ')}`;
  enc.lines.push(`> ${summary}.`);
  logSummary(game, summary, S.bgreen);
  if (lost.length) {
    const gone = `Lost for lack of room: ${lost.join(', ')}`;
    enc.lines.push(`> ${gone}.`);
    logSummary(game, gone, S.byellow);
  }
  resolveAnomaly(game, enc);
}

// What the encounter window (step 4) draws: title, danger, turn, hull, scene text with {name}
// filled, the '> ...' result lines and the choices on show with skill and chance.
function encounterView(game) {
  const enc = game.encounter;
  if (!enc) return null;
  const a = anomalyOf(game, enc);
  const choices = visibleChoices(game, enc).map((c) => {
    const info = checkInfo(game, enc, c);
    return { label: c.label, skill: info.skill, chance: info.chance };
  });
  return { title: a.name.toUpperCase(), danger: a.danger, turn: enc.turn,
    hull: game.ship.hull, maxHull: game.ship.maxHull,
    text: sceneOf(game, enc).text.replace(/\{name\}/g, a.name), lines: enc.lines, choices,
    done: enc.done, outcome: enc.outcome };
}

// Clear a finished (or abandoned) encounter; step 4 calls this on any key once it is done.
function closeEncounter(game) {
  game.encounter = null;
}

module.exports = { skills, checkInfo, anomalyAt, knownAnomalies, anomalyCounts, investigateInfo, startEncounter,
  choose, encounterView, closeEncounter };