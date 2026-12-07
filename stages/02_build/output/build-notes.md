# Build notes: VS-001

Brief: `stages/01_design/output/brief.md` (revision 2). Branch: `task/VS-001`. File: `game/starship.js` (1,061 → ~1,940 lines).

## What changed, by function

### galaxy
- `randomName(rnd)` extracted from `genGalaxy` (same random-number sequence, so every existing seed produces the same galaxy). Added `randomUniverseName`, `randomCaptainName`, `SHIP_PREFIX`.

### game
- `newGame` split into `newUniverse(seed, name)` + `newCaptainGame(universe, captainName)`; `newGame(seed, universeName, captainName)` kept as a shortcut.
- `buildGalaxy(universe)` regenerates the galaxy and applies `world` (surveyed planets, station stock). `syncWorld(game)` copies them back.
- `captainLost(game, cause)`: registry entry marked dead with cause/place/final stats, wreck stored, history entry, `pending.deathSave`.
- `enterCell`: first survey is stored as `{ by, time }` and written to history; planets surveyed by another captain pay nothing and say so once.
- `dock` sets `pending.dockSave`; `update` advances `universe.time`.
- Ship names are generated per captain from the universe seed and captain id (deterministic).

### saves (new section)
- `writeJsonAtomic` (tmp → copy old to `.prev` → rename), `loadSettings` / `saveSettings`, `slugify`, `uniqueFolder`, `folderPath` (rejects anything but a plain kebab-case folder name), `serializeUniverse`, `saveUniverse`, `readSave`, `universeFromSave`, `gameFromSave` (returns null for a dead captain), `loadUniverse`, `listUniverses` (newest first, unreadable last), `deleteUniverse`.

### controls (new section)
- `CONTROLS` table, `helpLine(ctx)`, `controlsLines()`. The bottom help line is built from it.

### app & menus (new section)
- `newState`, `openMainMenu`, `enterGame`, `doSave`, `processPending`, `tick` (pauses on any overlay), `askNames`, `startNewUniverse`, `recruitCaptain`, `playUniverse`.
- Drawing: `drawMainMenu`, `drawUniverseList`, `drawEntry`, `drawControls`, `drawOptions`, `drawConfirm`, `drawGameOver`, `drawGame`; `render` dispatches on overlays then screen.

### input
- `handleKey` dispatches to `handleConfirm`, `handleEntry`, `handleControls`, `handleMenu`, `handleOptions`, `handleGameKey`.
- Q opens the options menu everywhere in the game; Esc on the bridge opens it. The old "press Q twice" quit and the R "new galaxy" key are gone.

### main
- Starts at the main menu. `--seed` applies to New Universe; new `--data-dir`. Each key press runs `processPending`.
- Self-test split into `selftestNavigation` (unchanged checks) and `selftestShell` (all VS-001 acceptance items), run against a temp folder with a fake clock.

## Docs updated
- `_shared/architecture.md`: new sections, state layers, save layout, invariants.
- `stages/02_build/references/game-loop-and-input.md`: tick/pause, pending saves, dispatch order, "add to CONTROLS".
- `stages/03_test/references/selftest-guide.md`: what the self-test covers, saves in tests.

## Acceptance list
All 20 items implemented; each maps to one or more `ok` lines in `stages/03_test/output/check.md`.

## Left out / notes
- Wrecks are stored but not yet visible or salvageable (VS-002, as agreed).
- `starship.js` is now ~1,940 lines, past the 1,500-line threshold. Recommended next task: split into modules (refactor only) before VS-002.
- Ctrl+C still exits without saving, by design; autosave-on-dock limits what can be lost.
- Not tested in a real interactive terminal by Claude (no TTY in this session); every screen is checked through `render(...).toPlain()` at 80x24. A quick manual play-through is recommended before merging.
