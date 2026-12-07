# Architecture of game/starship.js

One file, sections in this order. Find code by function name, not line number.

| Section | Key names | Responsibility |
|---|---|---|
| utilities | `mulberry32`, `clamp`, `S` (ANSI styles) | Seeded RNG, helpers |
| screen | `Screen` (`put`, `toAnsi`, `toPlain`) | Off-screen character buffer |
| modules | `SLOTS`, `CATALOG`, `shipStats` | Ship equipment and derived stats |
| galaxy | `T`, `TILE`, `randomName`, `genGalaxy`, `nearStar` | World data and generation |
| pathing | `astar`, `planRoute`, `routeEstimate` | Navigation |
| game | `newUniverse`, `buildGalaxy`, `syncWorld`, `newCaptainGame`, `newGame`, `captainLost`, `update`, `engage`, `enterCell`, `rerouteIfHazard`, station services | Rules and simulation |
| saves | `saveUniverse`, `readSave`, `gameFromSave`, `universeFromSave`, `loadUniverse`, `listUniverses`, `deleteUniverse`, `loadSettings`, `saveSettings` | Disk: universes and settings |
| UI | `drawHud`, `drawBridge`, `drawMap` | Read-only drawing of the game views |
| controls | `CONTROLS`, `helpLine`, `controlsLines` | The one list of keys (controls screen + help line) |
| app & menus | `newState`, `openMainMenu`, `enterGame`, `tick`, `processPending`, `startNewUniverse`, `recruitCaptain`, `playUniverse`, `draw*` menus, `render` | Screens above the game |
| input | `handleKey` → `handleConfirm`, `handleEntry`, `handleControls`, `handleMenu`, `handleOptions`, `handleGameKey` | Key → action, per screen, overlay, view and mode |
| main | `main`, `selftest`, `selftestNavigation`, `selftestShell` | Terminal setup, loop, headless test |

## State

- **App state** `state = { screen: 'menu' | 'game', menu, game, ui, confirm, entry, controls, settings, dataDir, seedArg, rnd, now }`. Never saved.
  - `confirm` (Y/N question), `entry` (typing a name) and `controls` are overlays, handled before any screen.
- **`game`** = `{ seed, universe, captainId, g (galaxy), ship, log, time, over, flags, pending }`: the living captain's game.
  - `game.time` is the captain's play time; `game.universe.time` is the universe clock and keeps running across captains.
  - `pending` is how the game layer asks the app to save (`deathSave`, `dockSave`). The game layer never touches the disk.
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

## Splitting into modules

The file passed 1,500 lines in VS-001. The split is its own refactor task:
`game/rng.js`, `screen.js`, `catalog.js`, `galaxy.js`, `pathing.js`, `sim.js`, `saves.js`, `controls.js`, `ui.js`, `menus.js`, `input.js`, `main.js`, keeping the boundaries in the table above.
