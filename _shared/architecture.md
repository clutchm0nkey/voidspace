# Architecture of the game (`game/`)

```
Play VoidSpace.cmd     double-click launcher (Windows): runs game/starship.js in a console window
game/
  starship.js          entry point only: command line, terminal setup, the 50 ms loop (main)
  src/                 the game, one concern per module
  test/selftest.js     headless self-test (node game/starship.js --selftest)
  test/systemstest.js  star system and world checks (VS-003 Part 1), called by selftest.js
  test/galaxytest.js   galaxy, factions, Shift travel checks (VS-003 Part 2), called by selftest.js
  test/anomalytest.js  anomaly generation, determinism, storage, detection and wrecks (Part 3)
  test/encountertest.js   the encounter engine: scripts, checks, fights, loot (Part 3)
  test/encountertest2.js  the encounter window and its keys, via handleKey (Part 3)
  test/maptest.js      anomaly glyphs, cursor panel, legend and listings (Part 3)
  test/savetest.js     Part 3 saves and Part 2 compatibility (Part 3)
  test/markettest.js   limited material selling and prices (Part 3)
```

## Modules, in dependency order

A module may only `require` modules **above** it in this table. No cycles. Find code by function name.

| File | Key names | Responsibility |
|---|---|---|
| `src/util.js` | `mulberry32`, `clamp`, `SQ2`, `E`, `S`, `fit` | Seeded RNG, maths helpers, ANSI styles, text fitting |
| `src/screen.js` | `Screen` (`put`, `toAnsi`, `toPlain`) | Off-screen character buffer |
| `src/catalog.js` | `SLOTS`, `CATALOG`, `mod`, `upgradeCost`, `buyPrice`, `shipStats` | Ship equipment and derived stats |
| `src/resources.js` | `RESOURCES` (each with a `value`), `rollDeposits`, `depositText` | Resource catalog, values and deposit rules; `salvage` and `alien_artifacts` are anomaly-only |
| `src/galaxy.js` | `MW`, `MH`, `T`, `TILE`, `ROMAN`, `idx`, `inb`, `randomName`, `nearStar` | The flight grid: size, tile types, names |
| `src/systemgen.js` | `genSystem`, `startReady`, `beltCell`, `polar` | One star system as data: stars, bands, bodies, stations, designations. Never generates anomalies |
| `src/galaxygen.js` | `genGalaxy`, `GALAXY_SIZES`, `SECTOR_CLASSES`, `systemOptions`, `systemSeed`, `hashStr` | Galaxy skeleton: sectors, classifications, profiles, factions, territory, system skeletons |
| `src/anomalygen.js` | `ANOMALY_GEN_VERSION`, `CATEGORIES`, `genAnomalies`, `wreckAnomaly`, `detectAnomalies` | Anomaly generation per system (reward rolled at generation), the dead captain's wreck anomaly, sensor detection range |
| `src/world.js` | `genWorld`, `ensureSystem`, `findSystem`, `findSector`, `findFaction`, `globalPos`, `buildGrid`, `baseCharts` | Skeleton + generated systems (lazy, stored, anomalies backfilled), station outfitting, the flight grid |
| `src/pathing.js` | `astar`, `planRoute`, `routeEstimate` | Navigation |
| `src/sim.js` | `enterSystem`, `bodyKnowledge`, `survey`, `sectorState`, `systemState`, `chartSector`, `newCaptainGame`, `newGame`, `captainOf`, `nearestPlace`, `captainLost`, `log`, `history`, `reveal`, `poiAt`, `addWaypoint`, `engage`, `allStop`, `dock`, `enterCell`, `update`, `install` | Rules, knowledge and simulation. Never touches the disk. Detects anomalies in `reveal` and on entry; frozen while `game.encounter` is set |
| `src/stations.js` | `refuel`, `repair`, `upgrade`, `buy`, `sell`, `buyShiftFuel`, `refine`, `synthesise`, `sellMaterial`, `buyCharts`, `marketRows`, `price` | Station services and the market list; material sales are limited by `stn.demand` |
| `src/travel.js` | `jumpInfo`, `jump`, `emergencyTow` | Shift jumps (checks with reasons, arrival) and the tow |
| `src/encounters.js` | `SCRIPTS`, `FIGHT` | The 9 encounter scripts and the fight choices as pure data. No logic, no requires |
| `src/anomalies.js` | `skills`, `checkInfo`, `anomalyAt`, `knownAnomalies`, `anomalyCounts`, `investigateInfo`, `startEncounter`, `choose`, `encounterView`, `closeEncounter` | The encounter engine: skills, checks with shown chance, fights, loot, death, history, resolution |
| `src/saves.js` | `defaultDataDir`, `loadSettings`, `saveSettings`, `serializeUniverse`, `saveUniverse`, `readSave`, `gameFromSave`, `universeFromSave`, `loadUniverse`, `listUniverses`, `deleteUniverse`, `removeOldUniverses` | Disk: universes and settings. `knowledge.anomalies` defaults to `{}` on a Part 2 save; station `demand`/`demandAt` are saved with the stations |
| `src/controls.js` | `CONTROLS`, `helpLine`, `controlsLines` | The one list of keys (controls screen + help line), incl. `I:inv` and the Encounter group |
| `src/systemview.js` | `systemRows`, `targetLines`, `drawSystem`, `moveSystemSel`, `selectedTarget` | System listing view (key 3), the ANOMALIES section and body/star/station/anomaly descriptions |
| `src/encounterview.js` | `drawEncounter` | The encounter window (80 x 24): wrapped scene text, result lines, choices with chance % |
| `src/starmaps.js` | `drawSector`, `drawGalaxy`, `sectorSystemAt` | Sector map (key 4) and Galaxy map (key 5), incl. the anomalies known/resolved line |
| `src/ui.js` | `logRows`, `newUI`, `drawHud`, `drawBridge`, `swapOptions`, `drawMap`, `drawLogAndHelp`, `drawGameOver` | Drawing the game views (read-only): map glyphs `?` `!` `x`, cursor panel, legend line |
| `src/menus.js` | `MAIN_ITEMS`, `OPTIONS`, `NAME_MAX`, `newState`, `openMainMenu`, `continueTarget`, `mainItemEnabled`, `enterGame`, `doSave`, `processPending`, `tick`, `startNewUniverse`, `recruitCaptain`, `playUniverse` | App state and flows above the game. No autosave while the encounter window is open |
| `src/render.js` | `render`, `drawGame`, `drawOptions`, menu / entry / controls / confirm screens | Picks what to draw each frame; draws the encounter window over the game |
| `src/input.js` | `handleKey` → `handleConfirm`, `handleEntry`, `handleControls`, `handleMenu`, `handleOptions`, `handleGameKey` | Key → action, per screen, overlay, view and mode. I on the bridge; 1-4 and any-key-close while an encounter is open |
| `starship.js` | `main` | Terminal and loop only |
| `test/selftest.js` | `selftest`, `selftestNavigation`, `selftestShell` | May require anything |
| `test/systemstest.js` | `selftestSystems` | May require anything |
| `test/galaxytest.js` | `selftestGalaxy` | May require anything |
| `test/anomalytest.js` | `selftestAnomalies` | May require anything |
| `test/encountertest.js` | `selftestEncounters` | May require anything |
| `test/encountertest2.js` | `selftestEncounterKeys` | May require anything |
| `test/maptest.js` | `selftestMaps` | May require anything |
| `test/savetest.js` | `selftestSaves` | May require anything |
| `test/markettest.js` | `selftestMarket` | May require anything |

Each module exports only what other modules or the tests use; everything else stays private to the file. When a new function is needed by a module above it, that is a sign it is in the wrong file.

## State

- **App state** `state = { screen: 'menu' | 'game', menu, game, ui, confirm, entry, controls, settings, dataDir, seedArg, rnd, now }`. Never saved.
  - `confirm` (Y/N question), `entry` (typing a name) and `controls` are overlays, handled before any screen.
- **`game`** = `{ seed, universe, captainId, systemId, g (flight grid of the current system), ship, knowledge, log, time, over, flags, pending, encounter }`: the living captain's game.
  - `game.time` is the captain's play time; `game.universe.time` is the universe clock and keeps running across captains.
  - `pending` is how `sim.js` asks the app to save (`deathSave`, `dockSave`). `processPending` in `menus.js` decides, and holds a `dockSave` while the encounter window is open.
  - `knowledge` = `{ sectors: { [id]: 'detected' | 'charted' | 'explored' }, systems: { [systemId]: { state: 'detected' | 'explored', charts?, orbits? } }, surveyed: [bodyId], anomalies: { [anomalyId]: 'detected' } }`: what this captain knows. `g.known` is the current system's `charts`.
  - `game.encounter` is the open encounter window: `{ anomalyId, scene, turn, flags, used, enemy, lines, absorbBonus, evade, done, outcome }`. It is **not saved** (quitting mid-encounter loses it), `update` does nothing while it is set (time is frozen), and no autosave happens until it is closed.
- **`universe`** = `{ name, folder, seed, time, nextCaptainId, registry, world: { galaxy, surveyed, wrecks, history } }`: outlives captains.
  - `world.galaxy` = `{ id, name, seed, generator, size, sectorGrid, factions, sectors: [{ id, x, y, name, classification, secondary, profile, danger, owner, state, systems: [skeleton | system] }], start }`. A system skeleton (`generated: false`) becomes a full system the first time it is needed (`ensureSystem`) and is stored from then on. Ownership (`owner`, `state`) lives on sectors, systems and stations and may change without regenerating.
  - A stored system carries `anomalies: [anomaly]` and `anomalyGen` (the generator version). A system stored before Part 3 gets its anomalies backfilled on first use, exactly as fresh generation gives. An anomaly = `{ id: '<systemId>.A<n>', name, category, x, y, nearId, danger, faintness, seed, trap, reward: { credits, data, shiftFuel, materials, modules, charts }, resolved: null | { by, time } }`; the reward is rolled at generation and fixed per universe, and `resolved` blocks every captain.
  - `world.surveyed[bodyId]` = `{ by, time }`: the first survey in the universe (only that one pays).
  - Wrecks in `world.wrecks` carry `anomalyId` once their system holds the wreck anomaly; a wreck saved without one becomes an anomaly when its system loads.
  - Stations carry `demand: { [materialId]: units }` and `demandAt: { [materialId]: time }` for the limited material sale; they are saved with the stations.
  - Stations in `game.g` *are* the stored world objects, so shop changes need no copying.
  - `registry`: one entry per captain ever. `record: {}` is where future facts (wanted level, bounties, reputation) go so they survive death.
- **`ui`** = `{ view: 'bridge' | 'map' | 'system', mode, slotSel, listSel, cursor, tabIdx, sysSel, options }`: presentation only, never saved.
- The ship also carries `shiftFuel` (tank of `SHIFT_TANK` = 8), `materials` (raw shift gas / exotic gas, hold of `MATERIALS_HOLD` = 20) and a `shift` slot.
- Anything that must survive a save belongs in `game.ship`, `universe`, or `game.knowledge`.

## The encounter engine

Encounters are data-driven. `src/encounters.js` holds the 9 scripts (one per anomaly category, as scenes with choices, checks and results) and the 4 fight choices, as pure data. The engine in `src/anomalies.js` runs any script: `skills(ship)` derives Piloting, Sensors, Engineering and Combat from the loadout; a check passes on `roll(1..100) + skill >= difficulty + 8 x danger`, with the window showing that same chance; rolls come from `mulberry32` seeded by the anomaly seed, the captain id, the turn and the choice, so the same choices always give the same results. `src/encounterview.js` draws the window. Adding content means adding data, not code.

## Saves on disk

```
<dataDir>/                     default %USERPROFILE%\.voidspace, override with --data-dir
  settings.json                { version, autosaveOnDock }
  saves/<universe-folder>/     kebab-case of the universe name, -2, -3 on clashes
    universe.json              the whole universe (meta, universe, living captain or null)
    universe.prev.json         the save before that
```
- The generated world **is** saved (`world.galaxy`) and never regenerated; each system records `version` (the generator that made it). The flight grid is rebuilt from it by `buildGrid`.
- Save format is version 3 (VS-003 Part 2). Readable older universes (versions 1 and 2) are deleted at start-up by `removeOldUniverses` (Harvey's decisions of 2026-12-07); unreadable folders are left alone. A Part 2 save (v3 without `knowledge.anomalies`, systems without anomalies) loads and plays: knowledge defaults to `{}` and anomalies are backfilled.
- Writes go to `.tmp`, the old file is copied to `.prev`, then the tmp is renamed in (`writeJsonAtomic`).
- A format change needs a new `SAVE_VERSION` and a migration in `readSave`; never silently change the meaning of a field.

## Invariants (do not break)

- The ship always has a reactor; reactors draw no power and cannot be switched off.
- Modules can only be refitted while the ship is not flying a course.
- Stars are impassable; A* never routes through them.
- The ship changes system only through `jump()` or `emergencyTow()` in `travel.js`; both go through `enterSystem`, which generates the system if needed and updates the captain's knowledge.
- `update(game, dt)` is the only place time advances; `dt` is capped at 0.2 s. `tick(state, dt)` calls it only when nothing is paused, and `update` returns early while `game.encounter` is set.
- Every frame is a full redraw from state. No partial screen patches.
- Death is final: a dead captain is never loaded. The universe is saved at the moment of death.
- The same seed and `SYSTEM_GEN_VERSION` must give an identical system. A change to generation output bumps `SYSTEM_GEN_VERSION`. See `stages/01_design/references/procedural-generation.md`.
- Anomalies are a separate generator: the same seed and `ANOMALY_GEN_VERSION` give identical anomalies, rewards included. `ANOMALY_GEN_VERSION` is **separate from `SYSTEM_GEN_VERSION`** (which stays 2; `genSystem` never touches anomalies), stored on the system as `anomalyGen`.
- An anomaly resolves once per universe: `resolved` on the anomaly (in the world), not per captain.
- Designations (`Name A III b`) are fixed at generation and never change.
- Every key `handleGameKey` reacts to is listed in `CONTROLS` (the self-test enforces it).
- Dependencies only point up the module table (checked in the build stage).