# Architecture of the game (`game/`)

```
Play VoidSpace.cmd     double-click launcher (Windows): runs game/starship.js in a console window
game/
  starship.js          entry point only: command line, terminal setup, the 50 ms loop (main)
  src/                 the game, one concern per module
  test/selftest.js     headless self-test (node game/starship.js --selftest)
```

## Modules, in dependency order

A module may only `require` modules **above** it in this table. No cycles. Find code by function name.

| File | Key names | Responsibility |
|---|---|---|
| `src/util.js` | `mulberry32`, `clamp`, `SQ2`, `E`, `S`, `fit` | Seeded RNG, maths helpers, ANSI styles, text fitting |
| `src/screen.js` | `Screen` (`put`, `toAnsi`, `toPlain`) | Off-screen character buffer |
| `src/catalog.js` | `SLOTS`, `CATALOG`, `mod`, `upgradeCost`, `buyPrice`, `shipStats` | Ship equipment and derived stats |
| `src/galaxy.js` | `MW`, `MH`, `T`, `TILE`, `idx`, `inb`, `randomName`, `genGalaxy`, `nearStar` | World data and generation |
| `src/pathing.js` | `astar`, `planRoute`, `routeEstimate` | Navigation |
| `src/sim.js` | `newUniverse`, `buildGalaxy`, `syncWorld`, `newCaptainGame`, `newGame`, `captainLost`, `update`, `engage`, `enterCell`, station services | Rules and simulation. Never touches the disk. |
| `src/saves.js` | `saveUniverse`, `readSave`, `gameFromSave`, `universeFromSave`, `loadUniverse`, `listUniverses`, `deleteUniverse`, `loadSettings`, `saveSettings` | Disk: universes and settings |
| `src/controls.js` | `CONTROLS`, `helpLine`, `controlsLines` | The one list of keys (controls screen + help line) |
| `src/ui.js` | `newUI`, `drawHud`, `drawBridge`, `drawMap`, `drawLogAndHelp`, `drawGameOver`, `swapOptions`, `shopRows` | Drawing the game views (read-only) |
| `src/menus.js` | `newState`, `openMainMenu`, `enterGame`, `tick`, `processPending`, `startNewUniverse`, `recruitCaptain`, `playUniverse`, `OPTIONS` | App state and flows above the game |
| `src/render.js` | `render`, `drawGame`, `drawOptions`, menu / entry / controls / confirm screens | Picks what to draw each frame |
| `src/input.js` | `handleKey` → `handleConfirm`, `handleEntry`, `handleControls`, `handleMenu`, `handleOptions`, `handleGameKey` | Key → action, per screen, overlay, view and mode |
| `starship.js` | `main` | Terminal and loop only |
| `test/selftest.js` | `selftest`, `selftestNavigation`, `selftestShell` | May require anything |

Each module exports only what other modules or the tests use; everything else stays private to the file. When a new function is needed by a module above it, that is a sign it is in the wrong file.

## State

- **App state** `state = { screen: 'menu' | 'game', menu, game, ui, confirm, entry, controls, settings, dataDir, seedArg, rnd, now }`. Never saved.
  - `confirm` (Y/N question), `entry` (typing a name) and `controls` are overlays, handled before any screen.
- **`game`** = `{ seed, universe, captainId, g (galaxy), ship, log, time, over, flags, pending }`: the living captain's game.
  - `game.time` is the captain's play time; `game.universe.time` is the universe clock and keeps running across captains.
  - `pending` is how `sim.js` asks the app to save (`deathSave`, `dockSave`). `processPending` in `menus.js` decides.
- **`universe`** = `{ name, folder, seed, time, nextCaptainId, registry, world: { surveyed, shops, wrecks, history } }`: outlives captains.
  - While playing, surveyed planets and station stock live on `game.g`; `syncWorld(game)` copies them into `universe.world` before a save or a new captain.
  - `registry`: one entry per captain ever. `record: {}` is where future facts (wanted level, bounties, reputation) go so they survive death.
- **`ui`** = `{ view, mode, slotSel, listSel, cursor, tabIdx, options }`: presentation only, never saved.
- Anything that must survive a save belongs in `game.ship`, `universe`, or the captain's charts (`g.known`).

## Saves on disk

```
<dataDir>/                     default %USERPROFILE%\.voidspace, override with --data-dir
  settings.json                { version, autosaveOnDock }
  saves/<universe-folder>/     kebab-case of the universe name, -2, -3 on clashes
    universe.json              the whole universe (meta, universe, living captain or null)
    universe.prev.json         the save before that
```
- The galaxy is never saved: `buildGalaxy(universe)` regenerates it from the seed and applies `world`.
- Writes go to `.tmp`, the old file is copied to `.prev`, then the tmp is renamed in (`writeJsonAtomic`).
- A format change needs a new `SAVE_VERSION` and a migration in `readSave`; never silently change the meaning of a field.

## Invariants (do not break)

- The ship always has a reactor; reactors draw no power and cannot be switched off.
- Modules can only be refitted while the ship is not flying a course.
- Stars are impassable; A* never routes through them.
- `update(game, dt)` is the only place time advances; `dt` is capped at 0.2 s. `tick(state, dt)` calls it only when nothing is paused.
- Every frame is a full redraw from state. No partial screen patches.
- Death is final: a dead captain is never loaded. The universe is saved at the moment of death.
- Galaxy generation must stay identical for a given seed (saves depend on it). See `stages/01_design/references/procedural-generation.md`.
- Every key `handleGameKey` reacts to is listed in `CONTROLS` (the self-test enforces it).
- Dependencies only point up the module table (checked in the build stage).
