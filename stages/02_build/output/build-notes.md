# Build notes: VS-003 Part 1 (Star systems)

Brief: `stages/01_design/output/brief.md` (approved 2026-12-07 with Harvey's four decisions). Branch: `task/VS-003-1`. Type: feature (part 1 of 4).

## What was built

- **`src/resources.js`** (new): the 13 resources in three tiers, per-class deposit chances, `rollDeposits` (every body gets at least one deposit; a sector `profile` multiplier is ready for Part 2).
- **`src/systemgen.js`** (new): `genSystem` makes one star system as data. It covers stellar configuration (single, close or wide binary, trinary, quaternary), orbit bands with zones, belts with gaps, planets with zone-driven characteristics, moons, rings, stations and nebula patches. Formal designations are assigned last. `startReady` holds the start guarantees.
- **`src/world.js`** (new): `genWorld` builds the galaxy → sector → system hierarchy (1 x 1 in Part 1). It re-rolls the start system until the guarantees hold. `buildGrid` draws a stored system onto the 120 x 60 flight grid: nebulae, orbit tracks (`:`), belts (`%`), stars, planets (`o`, gas giants `O`), moons (`c`) and stations. `baseCharts` is what every captain starts with: stars, stations and orbit tracks.
- **`src/galaxy.js`** (reduced): grid size, tile types (new `ORBIT` and `MOON`), names. The old random-walk `genGalaxy` is retired.
- **`src/sim.js`**:
  - `newUniverse` generates and stores the world.
  - `enterSystem` builds the grid and attaches the captain's charts.
  - `game.knowledge` holds per-captain charts and surveys.
  - `bodyKnowledge` reports unknown, detected or surveyed.
  - `survey` pays by body, and only for the first survey in the universe. Flying through a belt surveys it.
  - Wrecks record their `systemId`.
  - `buildGalaxy` and `syncWorld` are gone: stations in the grid are the stored world objects.
- **`src/saves.js`**: `SAVE_VERSION` 2. The captain's knowledge is saved, and the docked station is saved by id. `readSave` reports `older version (N)`. `removeOldUniverses` deletes readable older-version folders and leaves unreadable ones alone.
- **`src/menus.js`**: `newState` removes old universes and the main menu reports how many.
- **`src/systemview.js`** (new): the System listing (orbital tree, knowledge-gated), the long and short descriptions of stars, bodies and stations, selection and scrolling.
- **`src/ui.js`**:
  - HUD tabs `1 BRIDGE`, `2 SYS MAP`, `3 LISTING`.
  - Map glyphs come from the point of interest (star colour by type, `O` for gas giants).
  - Orbit tracks count as open space for route overlays.
  - The cursor panel uses the body description.
  - The legend has 3 lines.
- **`src/render.js`, `src/input.js`, `src/controls.js`**:
  - View `system` on key `3` (from the bridge and the map). Up/Down selects, Enter shows the selection on the map, M/2 opens the map, Esc/1 returns to the bridge.
  - Help lines shortened to fit (`U:upg`, `R:rep`, `Enter:wpt`, `1:bridge`).
  - The "Nav map" controls group is now "System map".
- **Tests:** `test/systemstest.js` (new, `selftestSystems`). `test/selftest.js` was adapted only where it assumed the old flat map:
  - The over-range leg now targets the farthest orbit cell.
  - Surveys are read from `world.surveyed`.
  - The key-coverage test also covers the System listing.

## Decisions made while building

- **Belts never sit on neighbouring bands.** At seed 237 two belts on adjacent bands merged into one wall, and their gaps did not line up, so no ship could pass. The sweep caught it. The generation rule was changed and the check now passes on all 455 belt systems.
- **The generated world is stored, not regenerated** (brief decision 6). Station objects are shared between the world and the grid, so shop changes need no sync step.
- **Detected vs surveyed.** A body in charted space shows its designation, class and orbit. A survey adds size, gravity, temperature, air, hazards, life, rings and deposits. An undetected body is "uncharted body", with no name.
- **Survey pay by body.** Barren 40, ice 50, belt 50, other rocky worlds 60–70, gas giant and oceanic 90, habitable 120, artificial and exotic 150, moons 40.

## Checks run in this stage

- No `require` points down the module order: util, screen, catalog, resources, galaxy, systemgen, world, pathing, sim, saves, controls, systemview, ui, menus, render, input.
- Every export is used by another module or a test. Six unused ones were removed.
- Largest files: `test/selftest.js` 380, `src/sim.js` 364. All under ~400.
- `node game/starship.js --selftest`: 100 checks, `SELFTEST OK`. The launcher run from `C:\` with `--selftest` also gives `SELFTEST OK`.

## Docs updated

`_shared/architecture.md`, `stages/01_design/references/procedural-generation.md` (rewritten), `game-design-and-balance.md` (survey pay), `stages/02_build/references/pathfinding.md` (orbit cost), `stages/03_test/references/selftest-guide.md`, `.claude/skills/vs-git-workflow/SKILL.md` (part branches `task/VS-NNN-P`).

## Not in Part 1

Galaxy and sector maps, factions, Shift travel (Part 2). Anomalies and wreck salvage (Part 3). Balance sweeps (Part 4).
