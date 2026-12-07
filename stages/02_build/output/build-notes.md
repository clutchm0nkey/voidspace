# Build notes: VS-003 Part 2 (Galaxy, sectors, factions and Shift travel)

Brief: `stages/01_design/output/brief.md` (approved 2026-12-07 with Harvey's four decisions). Branch: `task/VS-003-2`. Type: feature (part 2 of 4).

## What was built

- **`src/galaxygen.js`** (new): the galaxy skeleton.
  - Sector density field and classifications (primary + secondary) with resource profiles and danger.
  - Factions with all the spec's properties; homes, flood-fill territories, contested borders, pirate territory.
  - System skeletons with ownership states.
  - The start sector.
  - Galaxy sizes: Small, Medium, Large, or any custom size in code.
- **`src/world.js`**:
  - `genWorld(seed, size)` builds the galaxy and the guaranteed start system.
  - `ensureSystem` generates a skeleton into a full system on first need and stores it.
  - `outfitStations`: prices, refinery, materials, faction-leaning stock, Shift Drives.
  - Lookups: `findSector`, `findFaction`, `globalPos`.
- **`src/systemgen.js`**:
  - Options from the sector (profile, belt, nebula, odd worlds, max stations).
  - `SYSTEM_GEN_VERSION` 2 (shift gas deposits).
  - Start guarantees now require a shift-gas giant and 800cr+ of surveys.
  - Shift Drives are kept out of random shops.
- **`src/resources.js`**: new rare resource `shift_gas`, found in 15% of gas giants.
- **`src/catalog.js`**: new `SHIFT` slot (`SD`); Shift Drive Mk1–3 (range 4/7/11, fuel use 1/0.8/0.6, 1200cr); `SHIFT_TANK` 8; `MATERIALS_HOLD` 20.
- **`src/sim.js`**:
  - Captain knowledge for sectors and systems (`sectorState`, `systemState`, `chartSector`, explore on entry).
  - Harvesting of raw shift gas and exotic gas with the fuel scoop at surveyed gas giants.
  - Shift Drive damage from asteroid hits below half hull.
  - Station services moved out to `stations.js`; the tow moved to `travel.js`.
- **`src/stations.js`** (new): fuel, repairs (hull then drive), upgrades, the market, Shift Fuel, refinery (refine and synthesise), materials, sector charts, owner/danger prices. `marketRows` gives every market row its action.
- **`src/travel.js`** (new):
  - `jumpInfo` runs the checks in a fixed order, so the reason given is always the first thing to fix.
  - `jump` handles fuel, time and arrival outside the outermost orbit.
  - `emergencyTow` now also rescues from systems with no station.
- **`src/starmaps.js`** (new): the Sector map (key 4) and Galaxy map (key 5), with legends. Large galaxies use a compact, scrolling layout.
- **`src/saves.js`**: format v3 with sector and system knowledge. Version-2 universes are removed at start-up.
- **Menus, entry, render, input, controls**:
  - Galaxy size step in New Universe.
  - Views 4 and 5; jump confirmation.
  - Market list now scrolls and includes services.
  - HUD shows `SF n/8` and the five tabs.
  - Ship art gains the `SD` slot.
  - Help lines fit in 78 columns.
- **Tests**: `test/galaxytest.js` (new, `selftestGalaxy`, 42 checks). Existing tests adapted only where the flow or format changed: the New Universe size step, the v3 format, the 5 x 5 world, the start-system lookup and the key coverage for views 4 and 5.

## Decisions made while building

- **Start income guarantee.** Measured over 300 seeds, the worst start system held only 300cr of surveys. Adding 400cr start money and about 320cr from the spare modules leaves 1020cr, below the 1200cr drive, which would block progression (spec 12.2). The start system now needs at least 800cr of surveys; the median is 960cr.
- **Rescue from empty systems.** Some systems have no station (Dead Zones, Frontier). Arriving there short of Shift Fuel would strand the player forever. In such a system the beacon (B) now brings a long-range tug to the nearest system with a station, for 300cr.
- **Abandoned stations** keep fuel and repairs at double price, for the same reason. They have no market, Shift Fuel, refinery or charts.
- **The `+` mark** on the Sector map means drive, range and fuel allow the jump. Being docked or flying a course does not hide it.
- **Station services live in the market list** (key S) instead of new keys, because the docked help line was already full.

## Fixes after Harvey's play-test (2026-12-07)

- **Help line drawn over the log.** Every frame wrote the bottom-right cell of the screen. Some Windows consoles scroll the whole screen up one row when that cell is written, which put the help line on top of the newest log line (for example "Arrived at ..."). `Screen.toAnsi` no longer writes that cell, and the game turns terminal auto-wrap off while it runs (`ESC[?7l`, restored on exit).
- **Log 5 lines taller.** The log shows 9 lines when the terminal has 29 rows or more (the launcher opens 100 x 32), and shrinks back to 4 lines at the 80 x 24 minimum so the maps still fit (`logRows` in `ui.js`).
- **Sector density.** Every sector fills 50-70% of its 25 system positions (13-17 systems). Danger lowers the fill: about 17 at danger 0 down to 13 at danger 5, so dangerous space has bigger gaps and costs more Shift Fuel to cross. The per-class `systems` ranges are gone. `GALAXY_GEN_VERSION` is now 2; existing universes keep their stored galaxy.

## Checks run in this stage

- No `require` points down the module order: util, screen, catalog, resources, galaxy, systemgen, galaxygen, world, pathing, sim, stations, travel, saves, controls, systemview, starmaps, ui, menus, render, input.
- Every export is used by another module or a test.
- Largest files: `test/selftest.js` 392, `src/sim.js` 359. All under ~400.
- `node game/starship.js --selftest`: 150 checks, `SELFTEST OK`.

## Docs updated

`_shared/architecture.md`, `stages/01_design/references/procedural-generation.md`, `game-design-and-balance.md`, `stages/03_test/references/selftest-guide.md`. The epic plan moved to `stages/01_design/output/VS-003-plan.md`.

## Not in Part 2

Anomalies, wreck salvage, Shift Drives from anomalies (Part 3). Balance sweeps (Part 4). Diplomacy, reputation and combat (VS-004 onwards). Mining (VS-009).
