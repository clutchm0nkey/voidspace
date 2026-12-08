# Brief: VS-003 Part 3 Anomalies, discovery and salvage

Task: VS-003-3    Branch: task/VS-003-3    Date: 2026-12-08    Type: feature (part 3 of 4)    Status: awaiting Harvey's approval
Epic plan: `stages/01_design/output/VS-003-plan.md`. Spec: `external docs/TASK-VS-003.txt` sections 6 (anomalies), 7.2 and 7.3 (anomaly-only resources, discovery), 9 (knowledge), 10 (persistence).
Spec requirements covered: 013 (generate anomalies), 014 (anomaly discovery and exploration states), 015 (resource discovery and anomaly-only resources).
Builder: DEVPEON (local agent), reviewed by Claude before merge. Read "Notes for the builder" at the end before writing code.

## What and why
After Part 2 the player can explore, survey, buy a Shift Drive and jump, but a system is just bodies to survey and stations to trade at. Part 3 fills systems with **anomalies**: hidden places worth finding (derelicts, distress signals, alien structures, wrecks) that the player has to **detect with sensors**, **fly to** and **investigate**, at some risk, for rewards found nowhere else:
- salvage and modules, including a rare **Shift Drive**;
- Shift Fuel;
- research data;
- anomaly-only materials;
- charts of nearby sectors.

**Dead captains' wrecks** stop being invisible data and become Wreckage anomalies that the next captain can find and loot. This gives a reason to come back to a system after the surveys are done, and a second route to a Shift Drive besides buying one for 1200cr.

## Player experience

**Detection.** Anomalies are invisible until the ship's sensors pick them up. Each anomaly has a **faintness** (0, 2 or 4). It is detected when the ship comes within *sensor radius minus faintness* cells.
- With the starting Sensor Array Mk1 (radius 5) you must pass within 5, 3 or 1 cells.
- A Deep Scanner (radius 10+) finds faint ones from far away.
- **Distress** signals broadcast: they are detected as soon as you enter the system.

On detection the log says, for example:
```
Sensors: anomaly detected near Asterion A III - Distress signal.
```

**On the System map (key 2)** a detected anomaly is drawn over the cell it sits on:

| Glyph | Meaning |
|---|---|
| `?` | detected, not investigated, danger 0-2 |
| `!` | detected, not investigated, danger 3-5 |
| `x` | investigated, nothing left |

The side-panel legend gains a fourth line, `? anomaly  ! dangerous  x empty`. With the cursor on an anomaly, the panel shows:
- its name and category;
- its danger rating (0-5);
- the body it is near;
- its status: `detected`, or `investigated by Capt. <name>`.

**Investigating.**
1. Plot a waypoint onto the anomaly and fly there. Arriving says, for example, `Arrived at Derelict research station (61,30).`
2. On the bridge, press **I**. A confirm box asks, for example: `Investigate Derelict research station (danger 3)? Hull at risk.`
3. Y resolves it at once. The log reports what happened: rewards, damage, or both.

You cannot investigate while docked or flying a course. Each anomaly can be investigated **once per universe**. Afterwards it shows `x` for every captain, and the panel names the captain who emptied it.

**System listing (key 3)** gains an `ANOMALIES` section after the stations. It lists the anomalies this captain has detected, in the order found: name, danger and status. Enter on a row shows it on the System map, like a body.

**Sector map (key 4)** side panel: for an explored system it adds the line `Anomalies: 2 known, 1 investigated`.

**Market (key S)** gains `SELL` rows for raw materials in the hold. This is how anomaly-only materials turn into credits.

**Help line (bridge context)** gains `I:inv`. The Controls screen gets a row for I in the Bridge group.

## Design details

### Data

**Anomaly** (stored in the world on the system, in `system.anomalies`, an array):
```
{ id: 'B4.C3.A1',            // system id + '.A' + n, unique in the universe
  name: 'Derelict research station',
  category: 'derelict',      // one of the 9 categories below
  x, y,                      // cell on the system's 120 x 60 grid
  nearId: 'B4.C3.p3' | null, // the body it is associated with (spec 6.2), or null in open space
  danger: 0..5,
  faintness: 0 | 2 | 4,
  seed: <uint32>,            // drives its outcome; systemSeed(galaxySeed, id, 0)
  reward: { credits, data, shiftFuel, materials: {id: n}, modules: [{id, level}], charts: bool },
  investigated: null | { by: captainId, time } }
```
The reward is rolled **at generation**, so it is fixed per universe and covered by the seed. Dead captains' wrecks hold their real modules, cargo and credits.

**Captain knowledge** gains `knowledge.anomalies: { [anomalyId]: 'detected' }`. The `investigated` state lives on the anomaly itself, in the world, because the loot is gone for everyone.

**Wrecks.** `universe.world.wrecks` (already written by `captainLost` since VS-001) gains `anomalyId`. When a captain dies, `captainLost` also adds a Wreckage anomaly to the current system:
- name `Wreck of the <shipName>`;
- danger 1, faintness 2;
- reward: the wreck's modules plus cargo as modules, and its credits rounded down to half (the rest burned up);
- `nearId` null.

Wrecks already in a save without an `anomalyId` are converted the first time their system is loaded. A wreck's own captain is dead, so the wreck is always for someone else.

**New resources** (`resources.js`), anomaly-only and never in `DEPOSIT_TABLE`:

| id | Name | Tier |
|---|---|---|
| `salvage` | Salvaged components | special |
| `alien_artifacts` | Alien artifacts | rare |

Each `RESOURCES` entry gains a `value` (sell price in cr):
- basic 4;
- special 12;
- rare 35;
- `shift_gas` 20;
- `salvage` 15;
- `alien_artifacts` 60.

**No save-format bump.** `SAVE_VERSION` stays 3, so Harvey's Part 2 universes keep working:
- a loaded captain without `knowledge.anomalies` gets `{}`;
- a stored system without `anomalies` gets them generated on first use, from its own seed (deterministic, same as a fresh system);
- `SYSTEM_GEN_VERSION` stays 2, because `genSystem` itself does not change. Anomalies come from a separate generator with its own `ANOMALY_GEN_VERSION = 1`, stored on the system as `anomalyGen: 1`.

### Generation (`genAnomalies(system, sector, galaxySeed)`)

**Count per system** (one seeded roll): 0: 25%, 1: 40%, 2: 25%, 3: 10%. Add +1, maximum 4, in Ancient Ruins, Dead Zone, Uncharted and Pirate Territory sectors.

**Category** by weight. Base weight 1 for each of the 9 categories, multiplied by the sector bonus:

| Category | Example names | Danger offset | Faintness | Sector bonus (x3) |
|---|---|---|---|---|
| wreckage | Drifting freighter hulk, Shattered patrol cutter | 0 | 2 | Pirate Territory, Military |
| combat | Pirate hideout, Running battle, Hostile picket | +2 | 0 | Pirate Territory |
| alien | Alien monolith, Unknown structure | +1 | 4 | Ancient Ruins, Uncharted |
| scientific | Energy signature, Spatial distortion | 0 | 2 | Nebula |
| resource | Rich asteroid cluster, Crystal formation | 0 | 2 | Mining, Resource-Rich |
| distress | Distress beacon, Stranded courier | -1 | 0 (broadcast) | Standard, Agricultural |
| derelict | Abandoned station, Derelict research station | +1 | 0 | Dead Zone, Industrial |
| environmental | Radiation pocket, Gravitational shear | +1 | 2 | Nebula, Dead Zone |
| historical | Lost colony ruins, Ancient battlefield | 0 | 4 | Ancient Ruins |

- Danger = sector danger + category offset + a seeded −1..+1, clamped to 0-5.
- A distress anomaly is detected on system entry, whatever its faintness.

**Placement.**
- Pick a body (planet, moon or belt) and put the anomaly 2-4 cells from it. `nearId` is that body; a belt anomaly sits in or beside the belt.
- Or, with 25% chance, use an empty orbit-track cell with `nearId: null`.
- The cell must not hold a star, planet, moon, station or another anomaly, and must be inside the grid. Retry up to 20 times, then skip that anomaly.
- Never within 3 cells of a star, so the fuel-scoop zone stays clear.

**Rewards** (rolled at generation). The budget is `60 + 90 x danger` cr, split by category:

| Category | Mostly | Can also give |
|---|---|---|
| wreckage | modules (random catalog item, Mk1-2), salvage | credits |
| combat | credits, salvage | a module Mk2 |
| alien | alien_artifacts, data | Shift Drive (see below) |
| scientific | data (sold at stations like surveys) | charts of sectors within 2 |
| resource | 3-8 units of the sector's richest special/rare material, crystals or rare metals | |
| distress | Shift Fuel 1-3, credits | |
| derelict | modules, salvage, Shift Fuel | Shift Drive (see below) |
| environmental | data, exotic gas | |
| historical | alien_artifacts, charts | Shift Drive (see below) |

- Module value counts at its buy price × 0.4 against the budget.
- **Shift Drive from anomalies:** alien, derelict and historical anomalies of danger 2+ have an 8% chance to hold a Shift Drive. It is Mk1, or Mk2 at danger 4+.
- Pirate (unlawful) systems: combat anomalies there get ×1.5 credits.

**The start system** always has at least one anomaly, which teaches the mechanic:
- a distress or wreckage anomaly;
- danger ≤ 1 and faintness ≤ 2;
- a reward worth 100-250cr;
- no Shift Drive.

It is generated before the system's other anomalies, and it counts toward the total.

### Rules

**Detection** runs in `reveal()`, so it happens every time the sensors chart cells:
- range = `max(1, sensorRadius - faintness)`, using the same distance test as charting: `dx² + dy² ≤ r² + 1`;
- inside a nebula without nebula sight the radius is 1, as for charting;
- distress anomalies are detected in `enterSystem`.

**Investigate (I)** needs: undocked, no course, the ship on the anomaly's cell, the anomaly detected and not investigated. Otherwise the log says why:
- `No anomaly here.`
- `Undock first.`
- `All stop first.`
- `Already investigated by Capt. X.`

**Risk.** Roll the hazard once, from the anomaly seed and the captain id, so the same captain cannot retry for a different result.
- Chance = `0.12 x danger`, then × (1 − shield absorb).
- On a hazard:
  - hull damage `danger x 8 x (1 - absorb)`;
  - combat: `Ambush! Hostile ships open fire.` and damage ×1.5;
  - environmental: `Radiation surge.`, and 50% chance to damage the Shift Drive (if fitted);
  - others: `Structural collapse.`;
  - 25% chance to lose half the materials hold (`Cargo vented.`).
- **Hazards are only lethal at danger 4-5:**
  - At danger 0-3 the hull never drops below 1.
  - At danger 4-5 it can reach 0, and `captainLost(game, 'anomaly: <name>')` ends the captain.
  - The confirm box text warns: `... (danger 4)? This could destroy the ship.`
- Rewards are granted **even after a hazard**, unless the ship was destroyed.

**Granting rewards:**

| Reward | Where it goes |
|---|---|
| credits | `ship.credits` |
| data | `ship.surveyValue` (+1 to `ship.surveys`), sold on the next dock |
| Shift Fuel | the tank, up to its capacity; extra is lost, and the log says so |
| materials | the materials hold, up to `MATERIALS_HOLD`; extra is lost, and the log says so |
| modules | `ship.cargo` |
| charts | `chartSector` for every sector within 2 of this one |

After that:
- set `anomaly.investigated = { by: captainId, time }`;
- write a history entry, for example `Capt. X investigated Derelict research station in Asterion.`;
- autosave through `game.pending.dockSave = true`, like docking.

**Selling materials:** one market row per material held (at least 1 whole unit), `SELL <name> x<n>  <price>cr each`. Pressing it sells **all whole units** of that material at `price(stn, value)`. Abandoned stations do not buy.

### Balance impact
- A typical safe anomaly (danger 1) is worth about 150cr, roughly one or two good surveys.
- A danger-4 anomaly is worth about 420cr, at a 48% hazard chance without a shield.
- Shift Drives: roughly 1 in 40 systems outside the start holds one, so a lucky explorer can skip the 1200cr purchase, but it is not reliable. Part 4 tunes this with seed sweeps.
- Selling materials makes harvested gas a small extra income. Raw shift gas at 20cr is still worth more refined, since Shift Fuel costs 30cr to buy.

## Sections touched
- **New `src/anomalygen.js`**, between `galaxygen` and `world` in the module order:
  - `ANOMALY_GEN_VERSION`;
  - `CATEGORIES` table;
  - `genAnomalies(system, sector, galaxySeed, isStart)`;
  - `wreckAnomaly(system, wreck, n)`.
  - It may require util, catalog, resources, galaxy and systemgen only.
- **New `src/anomalies.js`**, after `travel` in the module order:
  - `investigateInfo(game)` returns `{ ok, reason, anomaly }`;
  - `investigate(game)`;
  - `anomalyAt(game, x, y)`;
  - `knownAnomalies(game)`.
- **`src/world.js`**: `ensureSystem` adds anomalies (new systems, and stored systems that lack them) and converts the system's unconverted wrecks.
- **`src/sim.js`**:
  - `reveal` detects anomalies;
  - `enterSystem` detects distress signals;
  - `captainLost` adds the wreck anomaly;
  - knowledge gets `anomalies: {}`.
  - Keep `sim.js` under 400 lines: move code out to `anomalies.js` if needed, but sim must not require a later module.
- **`src/resources.js`**: `value` for every resource; `salvage`, `alien_artifacts`.
- **`src/stations.js`**: `sellMaterial`, plus market rows.
- **`src/saves.js`**: save and load `knowledge.anomalies`, defaulting to `{}`.
- **`src/ui.js`**: map glyphs, cursor panel and legend line for anomalies.
- **`src/systemview.js`**: the ANOMALIES section of the listing.
- **`src/starmaps.js`**: the anomaly count line.
- **`src/input.js`**: I on the bridge, with confirm.
- **`src/controls.js`**: the I row and `I:inv` help.
- **Tests:** new `test/anomalytest.js` (`selftestAnomalies(tmp)`), called from `test/selftest.js`.
- **Docs:**
  - `_shared/architecture.md`: module order, anomaly data, knowledge;
  - `stages/01_design/references/procedural-generation.md`: the anomaly generation section;
  - `stages/01_design/references/game-design-and-balance.md`: reward budget, hazard formula, sell values;
  - `stages/03_test/references/selftest-guide.md`.

## Acceptance (each becomes a self-test assertion)
- [ ] Over 300 systems (100 seeds × 3 sectors), every anomaly has all spec 6.2 properties: unique id, name, category from the 9, parent system, location in the grid, `nearId` that is a real body or null, danger 0-5, reward, status.
- [ ] All 9 categories appear across those 300 systems, and category weights follow the sector: Ancient Ruins has more alien plus historical than Standard does.
- [ ] No anomaly shares a cell with a star, body, station or another anomaly; none is within 3 cells of a star.
- [ ] Over 300 seeds, the start system has an anomaly of danger ≤ 1 and faintness ≤ 2, worth 100-250cr, with no Shift Drive.
- [ ] The same galaxy seed gives identical anomalies, including rewards; a stored system without anomalies gets exactly the ones a fresh generation gives.
- [ ] A new captain knows no anomalies. A faint anomaly is not detected from outside `radius − faintness`, and is detected inside it. A distress anomaly is detected on entering its system.
- [ ] Undetected anomalies do not appear on the System map, System listing or cursor panel. Detected ones show `?` or `!`, investigated ones `x`.
- [ ] I refuses with the right reason when: not on an anomaly, docked, flying, or already investigated.
- [ ] Investigating grants the stored reward: credits, data, Shift Fuel (capped), materials (capped), modules into cargo, charts. It marks the anomaly investigated in the world, for every captain.
- [ ] The hazard roll is fixed per captain and anomaly. Danger 0-3 never takes the hull below 1. A danger-5 hazard can destroy the ship, and that goes through `captainLost`.
- [ ] Some alien, derelict or historical anomaly in a 100-seed sweep holds a Shift Drive, and investigating one puts a Shift Drive in cargo that can be installed in the SHIFT slot.
- [ ] A captain's death creates a Wreckage anomaly in that system holding the dead ship's modules and cargo. The next captain can detect it, investigate it and receive those modules. A wreck saved before Part 3 (no `anomalyId`) becomes an anomaly when its system loads.
- [ ] Anomaly knowledge and investigated state survive save and load. A Part 2 save (v3, no `knowledge.anomalies`, systems without anomalies) loads and plays.
- [ ] The market sells whole units of materials at the station price; abandoned stations do not buy.
- [ ] `I` appears in the bridge help line and on the Controls screen, and every help line is still 78 characters or less.
- [ ] All existing checks still pass (150 before this part).

## Out of scope
- Combat as a mechanic (VS-005): combat anomalies only deal damage and give loot.
- Faction reputation rewards (VS-004).
- Missions and faction clues for discovery.
- Repeatable or respawning anomalies.
- Anomaly markers on the Galaxy map.
- Mining (VS-009) and crafting (VS-010).
- Balance sweeps beyond the checks above (Part 4).

## Questions for Harvey (recommendations in bold)
1. Can an anomaly destroy the ship? **Yes, but only danger 4-5, with a warning in the confirm box.** Danger 0-3 leaves at least 1 hull.
2. Shift Drive from anomalies: **8% of alien, derelict and historical anomalies of danger 2+, Mk1 (Mk2 at danger 4+), never in the start system.**
3. Sell raw materials at stations? **Yes, it gives anomaly loot a use now.**
4. Keep your Part 2 universes? **Yes: no save-format bump; anomalies are added to them the first time each system loads.**

## Notes for the builder (DEVPEON)
Read these first:
- `AGENTS.md`
- `_shared/architecture.md`
- `_shared/coding-standards.md`
- `stages/02_build/CONTEXT.md`
- `stages/03_test/CONTEXT.md`

Then read every file you will change before changing it.

- **Branch:** work only on `task/VS-003-3`. Commit there with messages starting `VS-003-3: `. **Do not merge, push, rebase or delete branches.** Claude reviews and Harvey approves the merge.
- **Code style:** Node, CommonJS, zero dependencies, `'use strict'`. Source files use **CRLF line endings**: keep them CRLF when you edit. Match the existing style: 2-space indent, single quotes, short functions with a one-line comment saying why.
- **Module order** (a file may only `require` modules **earlier** in this list):
  util, screen, catalog, resources, galaxy, systemgen, galaxygen, **anomalygen**, world, pathing, sim, stations, travel, **anomalies**, saves, controls, systemview, starmaps, ui, menus, render, input.
- **Exports:** export only what another module or a test uses.
- **File size:** keep every file under about 400 lines. `sim.js` is at 359 and `test/selftest.js` at 392, so put new tests in `test/anomalytest.js`.
- **Randomness:** all randomness comes from `mulberry32` seeds derived from the galaxy seed and ids. Never use `Math.random` in game code.
- **Text:** only ASCII characters in anything drawn on screen.
- **Check after every step:** run `node game/starship.js --selftest`. Set `VS_TRACE=1` to see stack traces. The task is done only when it ends in `SELFTEST OK`, also through `Play VoidSpace.cmd --selftest`.
- **Write-ups:**
  - `stages/02_build/output/build-notes.md`: what was built, decisions you made, checks run;
  - `stages/03_test/output/check.md`: first line `pass` or `fail`, then a table of the acceptance items above with results and the total check count.
- **If anything in this brief is unclear or does not fit the code, stop and say so** instead of guessing.
- **Suggested order:**
  1. resources and anomalygen with their generation tests;
  2. world and sim (detection, wrecks) with tests;
  3. anomalies.js (investigate) with tests;
  4. saves;
  5. stations (sell);
  6. UI: map, listing, sector panel, controls, input;
  7. docs and write-ups.
