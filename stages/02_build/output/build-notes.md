# Build notes: VS-003 Part 3 (Anomalies, discovery and salvage)

Brief: `stages/01_design/output/brief.md` (approved 2026-12-08 with Harvey's decisions: turn-based encounters, limited material selling). Branch: `task/VS-003-3`. Type: feature (part 3 of 4). Commits: 54ec133 (step 1), d45fbd0 (2), 0779028 + 8c3817a (3 + review fixes), b2f94eb + 1973db5 (4 + fixes), fe2949f + a0de823 (5 + fix), b38ab74 (6), c712ca9 (7).

## What was built

- **`src/resources.js`**: every resource gained a `value` (basic 4, special 10, rare 30, `shift_gas` 16, `salvage` 14, `alien_artifacts` 60); new anomaly-only resources `salvage` and `alien_artifacts`, never in `DEPOSIT_TABLE`.
- **`src/anomalygen.js`** (new): `ANOMALY_GEN_VERSION` (1), `CATEGORIES` (the 9 categories with names, danger offsets, faintness, bonus sectors and reward components), `genAnomalies` (`rollCount`, `pickCategory`, `placeAnomaly`, `rollReward`, `richestMaterial`, `occupied`), `wreckAnomaly` (the dead captain's Wreckage anomaly) and `detectAnomalies` (sensor range minus faintness, same distance test as charting). RNG stream `systemSeed(galaxySeed, systemId, 7)`; rewards rolled at generation within the budget `60 + 90 x danger`.
- **`src/world.js`**: `ensureSystem` generates the anomalies of a new system and backfills a stored system that lacks them (exactly what fresh generation gives), then converts the system's wrecks that have no `anomalyId` into Wreckage anomalies; `outfitStations` prices every material it sells at least at its resource `value` (exotic gas fix).
- **`src/sim.js`**: `knowledge` gains `anomalies: {}`; `reveal` detects anomalies in sensor range (with a sensors log line); `enterSystem` detects distress beacons; `captainLost` adds the wreck anomaly to the system and stamps `wreck.anomalyId`; `update` returns early while `game.encounter` is set.
- **`src/encounters.js`** (new): `SCRIPTS` — the 9 scene scripts as data (text, choices, checks, results: log, damage, flag, goto, fight, loot, end) — and `FIGHT`, the four fight choices. No logic, no requires.
- **`src/anomalies.js`** (new): the engine. `skills` (Piloting, Sensors, Engineering, Combat from `shipStats`), `checkInfo` (difficulty incl. the derelict's `live` +20 and the `scanned` −15, and the shown chance), `investigateInfo` (the four refusal reasons), `startEncounter` / `choose` (scenes, fights, `fightTurn`, seeded rolls per captain/anomaly/turn/choice), `applyDamage` (hull 0 mid-result calls `captainLost` with the anomaly named), `enemyAttack` (0.6 hit, 0.3 after evade, halved damage), `doLoot` (all or half, caps for fuel tank and materials hold, modules to cargo, charts within 2, "lost for lack of room" line), `resolveAnomaly` (world stamp, history entry, `dockSave`), `encounterView`, `closeEncounter`, plus `anomalyAt`, `knownAnomalies`, `anomalyCounts` for the views.
- **`src/encounterview.js`** (new): `drawEncounter` — the 80 x 24 window with a bordered top carrying the name and danger, turn, hull bar, word-wrapped scene text, result lines and choices with skill and chance % (or the outcome and "Press any key" when done).
- **`src/render.js`**: draws the encounter window over the game when `game.encounter` is set.
- **`src/input.js`**: I on the bridge starts an encounter; while the window is open, keys 1-4 go to `choose`, any key closes a finished one, other keys are ignored.
- **`src/controls.js`**: the `I:inv` row in the Bridge group and the Encounter group (`1-4:choose`, `any:close`); the encounter help line replaces the bridge one while open.
- **`src/ui.js`**: map glyphs over anomaly cells (`?` danger ≤ 2, `!` danger ≥ 3, `x` resolved), the cursor panel description (name, category, danger, near body, status, who resolved it), the legend line, and the encounter help context.
- **`src/systemview.js`**: the ANOMALIES section of the System listing (detected anomalies with danger and status, selectable, Enter shows the anomaly on the map) and `targetLines` for anomalies.
- **`src/starmaps.js`**: the `Anomalies: n known, m resolved` line in the Sector map side panel.
- **`src/saves.js`**: `knowledge.anomalies` saved and loaded, defaulting to `{}` for a Part 2 save; station `demand` and `demandAt` saved with the stations; `game.encounter` is never saved.
- **`src/stations.js`**: `sellMaterial` (at most 6 whole units per material, `floor(value / 2)` regardless of `priceMult`, demand recovering 1 unit per 120 units of `universe.time`, abandoned stations refuse) and the SELL market rows (`SELL <material> x<n> (buys <demand>) <price>cr each`, no row without a whole unit).
- **Tests** (new, called from `test/selftest.js`): `anomalytest.js` (generation, determinism, backfill, detection, wrecks), `encountertest.js` (all scripts, checks, fights, loot, Shift Drive), `encountertest2.js` (window and keys through `handleKey`), `maptest.js` (glyphs, panel, legend, listings), `savetest.js` (Part 3 saves and Part 2 compatibility), `markettest.js` (sell limits and prices).

## Decisions made while building (beyond the brief)

- **"Unlawful system" for the combat x1.5 credits** means a system with no owner or state `hostile` (owner faction not lawful, or pirate-held).
- **Data and Shift Fuel / charts count against the reward budget at 1:1, 30cr and 100cr**; the Shift Drive (8% rule) is added on top of the budget.
- **Sector bonus x3 also applies for a matching secondary classification** (x9 if both).
- **Random module rewards exclude the Shift Drive**; the anomaly-gen RNG stream is `systemSeed(galaxySeed, systemId, 7)`; wreck anomaly seeds derive from the system seed.
- **The teaching anomaly is retried if its placement fails**, so the start system always has one.
- **Half loot keeps modules 0, 2, 4...**; environmental drive damage is a `drive` result field; Divert power caps total absorb at 0.9.
- **The System map legend line is `? anom ! danger x empty`** (the brief's longer text does not fit the 25-column panel; the panel width was kept).
- **A finished encounter's help line is `any key:close`.**
- **Stored systems from earlier saves keep their old exotic gas price (6cr)**; only new outfits get the fix.
- **Review rounds fixed** (Claude's reviews of steps 3-5): the check roll scale, marking the anomaly resolved on `end` results, the evade duration (one attack), death mid-result (no loot, no resolve), window borders and reward listing, and the map panel width.

## Checks run in this stage

- No `require` points down the module order: util, screen, catalog, resources, galaxy, systemgen, galaxygen, anomalygen, world, pathing, sim, stations, travel, encounters, anomalies, saves, controls, systemview, encounterview, starmaps, ui, menus, render, input.
- Every export is used by another module or a test; all files under 400 lines (largest: `test/selftest.js` 399, `src/sim.js` 380).
- `node game/starship.js --selftest`: 303 checks, `SELFTEST OK`; also via `Play VoidSpace.cmd --selftest`. All 150 Part 2 checks are still present (three carry world-derived names — Rhaith A II / Ospho instead of Linysol A II / Narrhacor — same assertions).

## Left out

- Nothing from the brief. One coverage note: the distress **trap** branch (trap → fight "Pirate ambushers") has no dedicated assertion — the data and the trap flag are checked at generation, and the genuine branch is played to the courier scene; see `check.md`.
- Balance sweeps beyond the acceptance checks (Part 4); weapons and combat outside encounters (VS-005).

## Docs updated

`_shared/architecture.md` (module order, anomaly state, encounter engine, invariants), `stages/01_design/references/procedural-generation.md` (anomaly generation), `game-design-and-balance.md` (skills, checks, damage unit, fights, reward budget, material values, sell limits), `stages/03_test/references/selftest-guide.md` (the six new test files).