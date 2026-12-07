# Architecture of the game (`game/`)

```
Play VoidSpace.cmd     double-click launcher (Windows): runs game/starship.js in a console window
game/
  starship.js          entry point only: command line, terminal setup, the 50 ms loop (main)
  src/                 the game, one concern per module
  test/selftest.js     headless self-test (node game/starship.js --selftest)
  test/systemstest.js  star system and world checks (VS-003 Part 1), called by selftest.js
  test/galaxytest.js   galaxy, factions, Shift travel checks (VS-003 Part 2), called by selftest.js
```

## Modules, in dependency order

A module may only `require` modules **above** it in this table. No cycles. Find code by function name.

| File | Key names | Responsibility |
|---|---|---|
| `src/util.js` | `mulberry32`, `clamp`, `SQ2`, `E`, `S`, `fit` | Seeded RNG, maths helpers, ANSI styles, text fitting |
| `src/screen.js` | `Screen` (`put`, `toAnsi`, `toPlain`) | Off-screen character buffer |
| `src/catalog.js` | `SLOTS`, `CATALOG`, `mod`, `upgradeCost`, `buyPrice`, `shipStats` | Ship equipment and derived stats |
| `src/resources.js` | `RESOURCES`, `DEPOSIT_TABLE`, `rollDeposits`, `depositText` | Resource catalog and deposit rules |
| `src/galaxy.js` | `MW`, `MH`, `T`, `TILE`, `ROMAN`, `idx`, `inb`, `randomName`, `nearStar` | The flight grid: size, tile types, names |
| `src/systemgen.js` | `genSystem`, `startReady`, `beltCell`, `polar` | One star system as data: stars, bands, bodies, stations, designations |
| `src/galaxygen.js` | `genGalaxy`, `GALAXY_SIZES`, `SECTOR_CLASSES`, `systemOptions`, `systemSeed`, `hashStr` | Galaxy skeleton: sectors, classifications, profiles, factions, territory, system skeletons |
| `src/world.js` | `genWorld`, `ensureSystem`, `findSystem`, `findSector`, `findFaction`, `globalPos`, `buildGrid`, `baseCharts` | Skeleton + generated systems (lazy, stored), station outfitting, the flight grid |
| `src/pathing.js` | `astar`, `planRoute`, `routeEstimate` | Navigation |
| `src/sim.js` | `enterSystem`, `bodyKnowledge`, `sectorState`, `systemState`, `chartSector`, `survey`, `newCaptainGame`, `newGame`, `captainLost`, `update` (incl. harvesting), `engage`, `enterCell`, `install` | Rules, knowledge and simulation. Never touches the disk. |
| `src/stations.js` | `refuel`, `repair`, `upgrade`, `buy`, `sell`, `buyShiftFuel`, `refine`, `synthesise`, `buyCharts`, `marketRows`, `price` | Station services and the market list |
| `src/travel.js` | `jumpInfo`, `jump`, `emergencyTow` | Shift jumps (checks with reasons, arrival) and the tow |
| `src/saves.js` | `saveUniverse`, `readSave`, `gameFromSave`, `universeFromSave`, `loadUniverse`, `listUniverses`, `deleteUniverse`, `removeOldUniverses`, `loadSettings`, `saveSettings` | Disk: universes and settings |
| `src/controls.js` | `CONTROLS`, `helpLine`, `controlsLines` | The one list of keys (controls screen + help line) |
| `src/starmaps.js` | `drawSector`, `drawGalaxy`, `sectorSystemAt` | Sector map (key 4) and Galaxy map (key 5) |
| `src/systemview.js` | `systemRows`, `targetLines`, `drawSystem`, `moveSystemSel`, `selectedTarget` | System listing view (key 3) and body/star/station descriptions |
| `src/ui.js` | `newUI`, `drawHud`, `drawBridge`, `drawMap`, `drawLogAndHelp`, `drawGameOver`, `swapOptions`, `shopRows` | Drawing the game views (read-only) |
| `src/menus.js` | `newState`, `openMainMenu`, `enterGame`, `tick`, `processPending`, `startNewUniverse`, `recruitCaptain`, `playUniverse`, `OPTIONS` | App state and flows above the game |
| `src/render.js` | `render`, `drawGame`, `drawOptions`, menu / entry / controls / confirm screens | Picks what to draw each frame |
| `src/input.js` | `handleKey` → `handleConfirm`, `handleEntry`, `handleControls`, `handleMenu`, `handleOptions`, `handleGameKey` | Key → action, per screen, overlay, view and mode |
| `starship.js` | `main` | Terminal and loop only |
| `test/selftest.js` | `selftest`, `selftestNavigation`, `selftestShell` | May require anything |
| `test/systemstest.js` | `selftestSystems` | May require anything |
| `test/galaxytest.js` | `selftestGalaxy` | May require anything |

Each module exports only what other modules or the tests use; everything else stays private to the file. When a new function is needed by a module above it, that is a sign it is in the wrong file.

## State

- **App state** `state = { screen: 'menu' | 'game', menu, game, ui, confirm, entry, controls, settings, dataDir, seedArg, rnd, now }`. Never saved.
  - `confirm` (Y/N question), `entry` (typing a name) and `controls` are overlays, handled before any screen.
- **`game`** = `{ seed, universe, captainId, systemId, g (flight grid of the current system), ship, knowledge, log, time, over, flags, pending }`: the living captain's game.
  - `game.time` is the captain's play time; `game.universe.time` is the universe clock and keeps running across captains.
  - `pending` is how `sim.js` asks the app to save (`deathSave`, `dockSave`). `processPending` in `menus.js` decides.
  - `knowledge` = `{ sectors: { [id]: 'detected' | 'charted' | 'explored' }, systems: { [systemId]: { state: 'detected' | 'explored', charts?, orbits? } }, surveyed: [bodyId] }`: what this captain knows. `g.known` is the current system's `charts`.
- **`universe`** = `{ name, folder, seed, time, nextCaptainId, registry, world: { galaxy, surveyed, wrecks, history } }`: outlives captains.
  - `world.galaxy` = `{ id, name, seed, generator, size, sectorGrid, factions, sectors: [{ id, x, y, name, classification, secondary, profile, danger, owner, state, systems: [skeleton | system] }], start }`. A system skeleton (`generated: false`) becomes a full system the first time it is needed (`ensureSystem`) and is stored from then on. Ownership (`owner`, `state`) lives on sectors, systems and stations and may change without regenerating.
  - `world.surveyed[bodyId]` = `{ by, time }`: the first survey in the universe (only that one pays).
  - Stations in `game.g` *are* the stored world objects, so shop changes need no copying.
  - `registry`: one entry per captain ever. `record: {}` is where future facts (wanted level, bounties, reputation) go so they survive death.
- **`ui`** = `{ view: 'bridge' | 'map' | 'system', mode, slotSel, listSel, cursor, tabIdx, sysSel, options }`: presentation only, never saved.
- The ship also carries `shiftFuel` (tank of `SHIFT_TANK` = 8), `materials` (raw shift gas / exotic gas, hold of `MATERIALS_HOLD` = 20) and a `shift` slot.
- Anything that must survive a save belongs in `game.ship`, `universe`, or `game.knowledge`.

## Saves on disk

```
<dataDir>/                     default %USERPROFILE%\.voidspace, override with --data-dir
  settings.json                { version, autosaveOnDock }
  saves/<universe-folder>/     kebab-case of the universe name, -2, -3 on clashes
    universe.json              the whole universe (meta, universe, living captain or null)
    universe.prev.json         the save before that
```
- The generated world **is** saved (`world.galaxy`) and never regenerated; each system records `version` (the generator that made it). The flight grid is rebuilt from it by `buildGrid`.
- Save format is version 3 (VS-003 Part 2). Readable older universes (versions 1 and 2) are deleted at start-up by `removeOldUniverses` (Harvey's decisions of 2026-12-07); unreadable folders are left alone.
- Writes go to `.tmp`, the old file is copied to `.prev`, then the tmp is renamed in (`writeJsonAtomic`).
- A format change needs a new `SAVE_VERSION` and a migration in `readSave`; never silently change the meaning of a field.

## Invariants (do not break)

- The ship always has a reactor; reactors draw no power and cannot be switched off.
- Modules can only be refitted while the ship is not flying a course.
- Stars are impassable; A* never routes through them.
- The ship changes system only through `jump()` or `emergencyTow()` in `travel.js`; both go through `enterSystem`, which generates the system if needed and updates the captain's knowledge.
- `update(game, dt)` is the only place time advances; `dt` is capped at 0.2 s. `tick(state, dt)` calls it only when nothing is paused.
- Every frame is a full redraw from state. No partial screen patches.
- Death is final: a dead captain is never loaded. The universe is saved at the moment of death.
- The same seed and `SYSTEM_GEN_VERSION` must give an identical system. A change to generation output bumps `SYSTEM_GEN_VERSION`. See `stages/01_design/references/procedural-generation.md`.
- Designations (`Name A III b`) are fixed at generation and never change.
- Every key `handleGameKey` reacts to is listed in `CONTROLS` (the self-test enforces it).
- Dependencies only point up the module table (checked in the build stage).
