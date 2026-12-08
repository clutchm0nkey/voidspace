'use strict';
// Disk: universe folders, settings, serialising and loading universes.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MW, MH } = require('./galaxy');
const { enterSystem, captainOf, nearestPlace, log } = require('./sim');

// <dataDir>/settings.json and <dataDir>/saves/<universe-folder>/universe.json (+ universe.prev.json).
// 2 = VS-003 star systems, 3 = VS-003 Part 2 galaxy. Older universes cannot be converted
// (their world has no galaxy around it): removeOldUniverses deletes them.
const SAVE_VERSION = 3;

const DEFAULT_SETTINGS = { version: 1, autosaveOnDock: true };

const defaultDataDir = () => path.join(os.homedir(), '.voidspace');

const savesDir = (dataDir) => path.join(dataDir, 'saves');

// Write to a temp file, keep the old file as a backup, then swap the new one in.
function writeJsonAtomic(file, obj, prevFile = null) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  if (prevFile && fs.existsSync(file)) fs.copyFileSync(file, prevFile);
  fs.renameSync(tmp, file);
}

function loadSettings(dataDir) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
    if (s && s.version === 1) return { ...DEFAULT_SETTINGS, ...s };
  } catch (_) { /* missing or unreadable: use defaults */ }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(dataDir, settings) {
  try { writeJsonAtomic(path.join(dataDir, 'settings.json'), settings); return null; } catch (e) { return e.message; }
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'universe';
}

function uniqueFolder(dataDir, name) {
  const base = slugify(name);
  let folder = base;
  for (let n = 2; fs.existsSync(path.join(savesDir(dataDir), folder)); n++) folder = `${base}-${n}`;
  return folder;
}

// A folder name from the list is only ever a single, plain path segment.
function folderPath(dataDir, folder) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(folder)) throw new Error(`Bad universe folder name: ${folder}`);
  return path.join(savesDir(dataDir), folder);
}

function serializeUniverse(game, savedAt) {
  const { universe, ship, g } = game, cap = captainOf(game), alive = cap && cap.status === 'active';
  const u = { ...universe };
  delete u.folder; // the folder is where the file lives, not part of it
  const lost = universe.registry.filter((c) => c.status === 'dead').length;
  const location = ship.docked ? ship.docked.name : `near ${nearestPlace(g, ship.x, ship.y).name}`;
  return {
    version: SAVE_VERSION,
    meta: { name: universe.name, savedAt, seed: universe.seed, time: Math.round(universe.time), lost,
      captain: alive ? { name: cap.name, shipName: cap.shipName, location, credits: ship.credits, hull: Math.ceil(ship.hull) } : null },
    universe: u,
    captain: alive ? {
      id: cap.id, time: game.time, log: game.log,
      systemId: game.systemId,
      knowledge: {
        surveyed: game.knowledge.surveyed.slice(),
        sectors: { ...game.knowledge.sectors },
        systems: Object.fromEntries(Object.entries(game.knowledge.systems).map(([id, k]) => [id, k.charts
          ? { state: k.state, orbits: k.orbits, charts: Buffer.from(k.charts.buffer, k.charts.byteOffset, k.charts.byteLength).toString('base64') }
          : { state: k.state }])),
        anomalies: { ...game.knowledge.anomalies }, // Part 3: a Part 2 save has none, and loads with {}
      },
      ship: { ...ship, docked: ship.docked ? ship.docked.id : null },
    } : null,
  };
}

function saveUniverse(dataDir, game, now = Date.now()) {
  try {
    if (!game.universe.folder) game.universe.folder = uniqueFolder(dataDir, game.universe.name);
    const dir = folderPath(dataDir, game.universe.folder);
    writeJsonAtomic(path.join(dir, 'universe.json'), serializeUniverse(game, new Date(now).toISOString()), path.join(dir, 'universe.prev.json'));
    return null;
  } catch (e) { return e.message; }
}

function readSave(dataDir, folder) {
  const data = JSON.parse(fs.readFileSync(path.join(folderPath(dataDir, folder), 'universe.json'), 'utf8'));
  if (data && typeof data.version === 'number' && data.version < SAVE_VERSION && data.universe) throw new Error(`older version (${data.version})`);
  if (!data || data.version !== SAVE_VERSION || !data.universe || !data.meta) throw new Error('unknown save format');
  return data;
}

function universeFromSave(data, folder) {
  const u = JSON.parse(JSON.stringify(data.universe));
  u.folder = folder;
  return u;
}

// The living captain's game, or null if the universe has none (dead captains never load).
function gameFromSave(data, folder) {
  if (!data.captain) return null;
  const universe = universeFromSave(data, folder), c = data.captain;
  if (!universe.registry.some((r) => r.id === c.id && r.status === 'active')) return null;
  const systems = {};
  for (const [id, k] of Object.entries(c.knowledge.systems)) {
    if (!k.charts) { systems[id] = { state: k.state }; continue; }
    const charts = Buffer.from(k.charts, 'base64');
    if (charts.length !== MW * MH) throw new Error('star charts are damaged');
    systems[id] = { state: k.state, orbits: k.orbits, charts: new Uint8Array(charts) };
  }
  const game = { seed: universe.seed, universe, captainId: c.id, systemId: null, g: null, ship: null, log: c.log || [],
    time: c.time || 0, over: false, flags: {}, pending: {},
    knowledge: { sectors: { ...c.knowledge.sectors }, systems, surveyed: c.knowledge.surveyed.slice(),
      anomalies: { ...(c.knowledge.anomalies || {}) } } }; // Part 2 saves lack knowledge.anomalies
  const g = enterSystem(game, c.systemId);
  const ship = JSON.parse(JSON.stringify(c.ship));
  ship.docked = ship.docked ? g.stations.find((s) => s.id === ship.docked) || null : null;
  game.ship = ship;
  return game;
}

function loadUniverse(dataDir, folder) { return gameFromSave(readSave(dataDir, folder), folder); }

// Every universe folder, newest save first; unreadable ones last with an error.
function listUniverses(dataDir) {
  let folders = [];
  try { folders = fs.readdirSync(savesDir(dataDir), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; }
  const out = [];
  for (const folder of folders) {
    let file;
    try { file = path.join(folderPath(dataDir, folder), 'universe.json'); } catch (_) { continue; }
    if (!fs.existsSync(file)) continue;
    try { out.push({ folder, meta: readSave(dataDir, folder).meta, error: null }); } catch (e) { out.push({ folder, meta: null, error: e.message }); }
  }
  return out.sort((a, b) => (b.meta ? b.meta.savedAt : '').localeCompare(a.meta ? a.meta.savedAt : ''));
}

// Universes saved by an older version (readable, version < SAVE_VERSION) are deleted.
// Unreadable folders are left alone: they may be a player's damaged save worth recovering.
function removeOldUniverses(dataDir) {
  let removed = 0;
  for (const u of listUniverses(dataDir)) {
    if (!u.error || !u.error.startsWith('older version')) continue;
    if (!deleteUniverse(dataDir, u.folder)) removed++;
  }
  return removed;
}

function deleteUniverse(dataDir, folder) {
  try { fs.rmSync(folderPath(dataDir, folder), { recursive: true, force: true }); return null; } catch (e) { return e.message; }
}

module.exports = { defaultDataDir, loadSettings, saveSettings, serializeUniverse, saveUniverse, readSave,
  universeFromSave, gameFromSave, loadUniverse, listUniverses, deleteUniverse, removeOldUniverses };
