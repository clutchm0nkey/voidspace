# Brief: VS-003 Part 3 Anomalies, discovery and salvage

Task: VS-003-3    Branch: task/VS-003-3    Date: 2026-12-08    Type: feature (part 3 of 4)    Status: approved 2026-12-08 with Harvey's decisions (below)
Epic plan: `stages/01_design/output/VS-003-plan.md`. Spec: `external docs/TASK-VS-003.txt` sections 6 (anomalies), 7.2 and 7.3 (anomaly-only resources, discovery), 9 (knowledge), 10 (persistence).
Spec requirements covered: 013 (generate anomalies), 014 (anomaly discovery and exploration states), 015 (resource discovery and anomaly-only resources).
Builder: DEVPEON (local agent), reviewed by Claude before merge. Read "Notes for the builder" at the end before writing code.

## Harvey's decisions (2026-12-08)
1. **Danger is real.** Investigating an anomaly is a turn-by-turn encounter. When it turns hostile, the player decides each turn whether to fight or try to escape, and it ends with the player winning, escaping or dying.
2. **Anomalies play out like a small RPG.** The player makes decisions step by step to reach the reward. For example, on a derelict ship they power down the auxiliary reactor before removing modules, or disengage the locks first. A wrong or failed step has consequences. Rewards are random, as in the generation rules below. The system must be data-driven so more scenes can be added later.
3. **Stations buy raw materials, but in limited amounts,** so it cannot be farmed. See the market rules.
4. **Part 2 universes keep working.** No save-format bump; anomalies are added to existing systems when they load.

## What and why
After Part 2 the player can explore, survey, buy a Shift Drive and jump, but a system is just bodies to survey and stations to trade at. Part 3 fills systems with **anomalies**: hidden places worth finding, such as derelicts, distress signals, alien structures and wrecks.

The player has to **detect** them with sensors and **fly to** them. Then they **play through** a short encounter, choosing what to do each turn based on their ship's equipment, to win rewards found nowhere else:
- salvage and modules, including a rare **Shift Drive**;
- Shift Fuel;
- research data;
- anomaly-only materials;
- sector charts.

**Dead captains' wrecks** become Wreckage anomalies the next captain can find and loot. This gives a reason to come back to a system after surveying it, a use for the ship's equipment beyond flying, and a second route to a Shift Drive.

## Player experience

### Detection
Anomalies are invisible until the ship's sensors pick them up. Each anomaly has a **faintness** (0, 2 or 4). It is detected when the ship comes within *sensor radius minus faintness* cells (minimum 1).
- With the starting Sensor Array Mk1 (radius 5), that means passing within 5, 3 or 1 cells.
- A Deep Scanner finds faint ones from far away.
- **Distress** beacons broadcast: they are detected on entering the system.

The log says, for example: `Sensors: anomaly detected near Asterion A III - Distress beacon.`

### On the maps
On the **System map (key 2)** a detected anomaly is drawn over its cell. Glyphs never rely on colour alone.

| Glyph | Meaning |
|---|---|
| `?` | detected, not resolved, danger 0-2 |
| `!` | detected, not resolved, danger 3-5 |
| `x` | resolved: nothing left |

The side-panel legend gains a fourth line, `? anomaly  ! dangerous  x empty`. With the cursor on an anomaly, the panel shows:
- name and category;
- `danger N`;
- the body it is near;
- status: `detected`, or `resolved by Capt. <name>`.

**System listing (key 3)** gets an `ANOMALIES` section after the stations: the detected anomalies, in the order found, with danger and status. Enter shows the selected row on the System map.

**Sector map (key 4)**: for an explored system, the side panel adds `Anomalies: 2 known, 1 resolved`.

### Encounters (the core of this part)
Fly onto a detected anomaly's cell, then press **I** on the bridge (help line `I:inv`). An **encounter window** opens over the game. **Game time stops** while it is open: no flight, no scooping, no autosave. Example, 80 x 24:

```
+-- DERELICT RESEARCH STATION ------------------------- danger 3 --+
| Turn 2                                   HULL [######--] 74/100  |
|                                                                  |
| The module bay is sealed by magnetic locks. Through the viewport |
| you can see two intact module racks.                             |
|                                                                  |
| > You powered down the auxiliary reactor. The hulk goes dark.    |
|                                                                  |
|  1  Disengage the mag locks          Engineering   62%           |
|  2  Force the bay doors              Combat        35%           |
|  3  Leave                                                        |
+------------------------------------------------------------------+
 1-3:choose
```

- Each turn shows a scene, the result of the last choice (`> ...` lines), and 2 to 4 numbered choices. Keys 1-4 pick a choice. There is no Esc: leaving is always one of the choices.
- A choice that needs a check shows **which ship skill it uses and the chance of success** right now, so decisions are informed.
- A failed check has a consequence:
  - hull damage;
  - a harder next step;
  - lost loot;
  - or hostiles arriving, which starts a **fight**.
- A **fight** offers, every turn:

  | Choice | Skill | On success |
  |---|---|---|
  | Fight | Combat | the enemy loses a hit |
  | Evasive manoeuvres | Piloting | the enemy's next attack is less likely to hit and does half damage |
  | Divert power to shields | Engineering | absorb +0.2 for the rest of the encounter, once |
  | Escape | Piloting | you get away |

  After each choice that does not end the fight, the enemy attacks. It ends in one of three ways:
  - **you win:** the enemy runs out of hits and you get the reward;
  - **you escape:** the encounter ends, the anomaly is not resolved and you can come back later;
  - **you die:** the hull reaches 0 and the captain is lost as with any death.
- When the encounter ends:
  - the reward is listed in the window, and the player presses any key to close it;
  - a resolved anomaly shows `x` for every captain in the universe and cannot be replayed;
  - leaving before the end changes nothing, but damage already taken stays.

### Market (key S)
`SELL <material> x<n>  <price>cr each` rows for raw materials in the hold, limited per station (see the rules).

### Controls
The Controls screen gets the I row (Bridge group) and an Encounter group (`1-4: choose`).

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
  seed: <uint32>,            // drives the encounter's rolls; systemSeed(galaxySeed, id, 0)
  trap: false,               // distress only: true = the beacon is a pirate ambush
  reward: { credits, data, shiftFuel, materials: {id: n}, modules: [{id, level}], charts: bool },
  resolved: null | { by: captainId, time } }
```
- The reward is rolled **at generation**, so it is fixed per universe and covered by the seed.
- The encounter's own state (scene, turn, flags, enemy) lives in `game.encounter` and is **not saved**. Quitting mid-encounter loses it.
- Rolls are deterministic per captain, anomaly, turn and choice, so reloading and choosing the same way gives the same result. Save-scumming does not pay.

**Captain knowledge** gains `knowledge.anomalies: { [anomalyId]: 'detected' }`. `resolved` lives on the anomaly, in the world.

**Wrecks.** `universe.world.wrecks` (written by `captainLost` since VS-001) gains `anomalyId`. On death, `captainLost` also adds a Wreckage anomaly to the current system:
- name `Wreck of the <shipName>`;
- danger 1, faintness 2;
- reward: the wreck's modules plus cargo as modules, and half its credits, rounded down;
- `nearId` null.

Wrecks already in a save without an `anomalyId` are converted the first time their system loads.

**New resources** (`resources.js`), anomaly-only and never in `DEPOSIT_TABLE`:

| id | Name | Tier |
|---|---|---|
| `salvage` | Salvaged components | special |
| `alien_artifacts` | Alien artifacts | rare |

Every resource gains a `value`:
- basic 4;
- special 10;
- rare 30;
- `shift_gas` 16;
- `salvage` 14;
- `alien_artifacts` 60.

**Versions.**
- `SAVE_VERSION` stays 3. A captain loaded without `knowledge.anomalies` gets `{}`.
- `SYSTEM_GEN_VERSION` stays 2 (`genSystem` does not change).
- Anomalies come from a separate generator with `ANOMALY_GEN_VERSION = 1`, stored on the system as `anomalyGen: 1`. A stored system without `anomalies` gets them on first use, from its own seed, exactly as a fresh generation would.

### Generation (`genAnomalies(system, sector, galaxySeed, isStart)`)

**Count per system** (one seeded roll): 0: 25%, 1: 40%, 2: 25%, 3: 10%. Add +1, maximum 4, in Ancient Ruins, Dead Zone, Uncharted and Pirate Territory sectors.

**Category** by weight. Base weight 1 for each category, multiplied by the sector bonus:

| Category | Names (pick one) | Danger offset | Faintness | Sector bonus (x3) |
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
- Distress: `trap` is true with 30% chance, or 60% in Pirate Territory.

**Placement.**
- Pick a body (planet, moon or belt) and put the anomaly 2-4 cells from it, with `nearId` that body.
- Or, with 25% chance, use an empty orbit-track cell with `nearId: null`.
- The cell must not hold a star, planet, moon, station or another anomaly, must be inside the grid, and must not be within 3 cells of a star.
- Retry up to 20 times, then skip that anomaly.

**Rewards.** The budget is `60 + 90 x danger` cr. Materials count at their sell price and modules at buy price × 0.4.

| Category | Mostly | Can also give |
|---|---|---|
| wreckage | modules (random catalog item, Mk1-2), salvage | credits |
| combat | credits, salvage | a module Mk2 |
| alien | alien_artifacts, data | Shift Drive |
| scientific | data (sold at stations like surveys) | charts of sectors within 2 |
| resource | 3-8 units of the sector's richest special/rare material, crystals or rare metals | |
| distress | Shift Fuel 1-3, credits (the courier's thanks) | |
| derelict | modules, salvage, Shift Fuel | Shift Drive |
| environmental | data, exotic gas | |
| historical | alien_artifacts, charts | Shift Drive |

- **Shift Drive:** alien, derelict and historical anomalies of danger 2+ have an 8% chance to hold one. It is Mk1, or Mk2 at danger 4+, and never in the start system.
- Combat anomalies in unlawful systems get ×1.5 credits.

**The start system** always has at least one teaching anomaly. It is generated first and counts toward the total:
- a genuine distress beacon (`trap: false`) or a wreckage;
- danger ≤ 1 and faintness ≤ 2;
- a reward worth 100-250cr;
- no Shift Drive.

### Rules: detection
Detection runs in `reveal()`, so it happens whenever the sensors chart cells:
- range = `max(1, sensorRadius - faintness)`, using the same distance test as charting: `dx² + dy² ≤ r² + 1`;
- inside a nebula without nebula sight the radius is 1, as for charting;
- distress anomalies are detected in `enterSystem`.

### Rules: ship skills and checks
Four skills come from the current loadout, using `shipStats(ship)`. A powered-off or missing module contributes 0.

| Skill | Formula | Starting ship |
|---|---|---|
| Piloting | `speed x 4 + (smart nav ? 10 : 0)` | 12 |
| Sensors | `radius x 3` | 15 |
| Engineering | `15 + 3 x spare power` (spare = powerOut − powerUse, minimum 0) | 27 |
| Combat | `4 x spare power + 40 x absorb` | 16 |

There are no weapons yet. Combat stands for overcharged plating and point defence, and weapons (VS-005) will add to it.

- A check passes when `roll(1..100) + skill ≥ difficulty + 8 x danger`, where the difficulty is the choice's base below.
- **The chance shown in the window** is `clamp(101 + skill − (difficulty + 8 x danger), 0, 100)` %, computed exactly as the roll is.
- Rolls come from `mulberry32((anomaly.seed ^ captainId x 7919 ^ turn x 104729 ^ choiceIndex x 31) >>> 0)`, so they are deterministic.
- Scene **flags** can lower later difficulties. `scanned` means −15 on every later check in this encounter.
- **Damage unit** = `(4 + 3 x danger) x (1 − absorb)`, rounded to 1 decimal. "dmg 1x" means one unit.
- Any damage that takes the hull to 0 ends the captain: `captainLost(game, '<cause> at <anomaly name>')`. The window closes and the usual SHIP DESTROYED box shows.

### Rules: fights
- **Enemy:** `{ name, hits: 1 + ceil(danger / 2), attack: 5 + 4 x danger }`. The name comes from the scene.
- **The four choices:**

  | Choice | Check | On success | On failure |
  |---|---|---|---|
  | Fight | Combat 50 | the enemy loses 1 hit | |
  | Evasive manoeuvres | Piloting 40 | this turn's enemy hit chance is 30% instead of 60%, and its damage is halved | normal attack |
  | Divert power to shields | Engineering 40 | absorb +0.2 (max 0.9) for the rest of the encounter; only offered once | |
  | Escape | Piloting 55 | the encounter ends, `You break away.` | the enemy attacks |

- **The enemy's attack**, unless it was destroyed or you escaped: it hits on a seeded roll < 0.6 (0.3 after a successful evade), for `attack x (1 − absorb)` damage.
- **Winning:** the enemy's hits reach 0, and the scene's win result applies. Usually that is the loot.

### Rules: scenes (data in `src/encounters.js`)
Each category has a script of scenes. A scene has:
- `text` (may use `{name}`);
- `choices`, each with:
  - `label`;
  - `check`: `{ skill, difficulty }` or null;
  - `onSuccess` and `onFail` results.

A result can do any of:
- `log` text;
- `damage` (in units);
- `flag` to set;
- `goto` a scene;
- `fight`: an enemy name;
- `loot`: `'all'` or `'half'`;
- `end`: `'resolved'` or `'left'`.

The engine in `src/anomalies.js` runs any script, so adding content later means adding data, not code. Choices with `once: true` disappear after use. "Leave" is `{ end: 'left' }`.

The 9 scripts below are the required content. The wording may be polished, but the steps, checks and results must match.

1. **derelict**
   - *S1:* "Docked with {name}. Its auxiliary reactor is still live and venting plasma."
     - Scan the structure [Sensors 40, once] → `scanned`; fail: nothing learned.
     - Power down the auxiliary reactor [Engineering 50] → S2; fail: surge, dmg 1x, stay.
     - Cut straight into the module bay [no check] → S2 with flag `live`.
     - Leave.
   - *S2:* "The module bay is sealed by magnetic locks." If `live` is set, every check here is +20 difficulty and failure damage is doubled.
     - Disengage the mag locks [Engineering 45] → loot all; fail: alarm, fight "Security drones".
     - Force the bay doors [Combat 55] → loot half (one module damaged in the breach, if any); fail: dmg 1x and fight "Security drones".
     - Leave.
   - Win the fight → loot all.
2. **wreckage** (also dead captains' wrecks)
   - *S1:* "{name} tumbles slowly in a cloud of debris."
     - Match its spin [Piloting 45] → S2; fail: debris hit, dmg 1x, stay.
     - Scan for intact compartments [Sensors 35, once] → `scanned`.
     - Leave.
   - *S2:* "Alongside. Cargo hold and module racks look intact."
     - Salvage carefully [Engineering 40] → loot all; fail: loot half.
     - Grab what you can and go [no check] → loot all, then a seeded 30% chance of fight "Scavenger skiff".
     - Leave.
   - Win the fight → end resolved (the loot was already taken).
3. **combat**
   - *S1:* "{name}: hostile ships on intercept course!" → fight, enemy "Pirate raiders".
   - Before the first fight turn, S1 offers:
     - Bluff that a patrol is near [Sensors 60, once] → `The pirates scatter.`, end left (they are still here next time); fail: fight.
     - Fight (starts the fight).
     - Escape [Piloting 55] → end left; fail: fight with the enemy getting a free attack.
   - Win → loot all.
4. **distress**
   - *S1:* "A weak voice on the beacon: {name} needs help."
     - Scan the source first [Sensors 40, once] → reveals truth: log "The signal is genuine." or "The signal is a recording: a trap."; fail: "Too much interference."
     - Answer and approach [no check] → if trap: fight "Pirate ambushers"; else S2.
     - Leave.
   - *S2:* "A stranded courier, life support failing."
     - Transfer power and patch them up [Engineering 35] → loot all (they pay you); fail: reactor strain dmg 0.5x, loot half.
     - Leave them → end resolved, no loot, log `You leave them to their fate.`
   - Win against the ambushers → loot half (the pirates' take), end resolved.
5. **alien**
   - *S1:* "{name} hums on frequencies your computer cannot name."
     - Study it from a distance [Sensors 50, once] → `scanned`.
     - Approach and attempt contact [Sensors 60] → S2; fail: energy discharge dmg 1.5x, stay.
     - Leave.
   - *S2:* "A chamber opens. Something waits inside."
     - Take the artifact [Engineering 55] → loot all; fail: fight "Guardian construct".
     - Leave.
   - Win → loot all.
6. **scientific**
   - *S1:* "Your instruments spike near {name}."
     - Take readings from the edge [Sensors 35] → loot all; fail: dmg 0.5x, stay.
     - Fly into its heart [Piloting 55] → loot all plus 50% more data; fail: dmg 1.5x, stay.
     - Leave.
7. **resource**
   - *S1:* "{name}: dense, unstable rock."
     - Survey the fracture lines [Sensors 35, once] → `scanned`.
     - Cut out the deposit [Engineering 45] → loot all; fail: rock slide dmg 1x, loot half.
     - Leave.
8. **environmental**
   - *S1:* "{name}: readings climbing fast."
     - Hold behind shields and sample [Combat 40] → loot all; fail: dmg 1.5x and a 50% seeded chance to damage the Shift Drive (if fitted), stay.
     - Dive in and out [Piloting 50] → loot all; fail: dmg 1x, stay.
     - Leave.
9. **historical**
   - *S1:* "{name}: silent for centuries."
     - Search the old records [Sensors 45, once] → `scanned`.
     - Land a team at the vault [no check] → S2.
     - Leave.
   - *S2:* "Old defences flicker as you approach the vault."
     - Bypass the defence grid [Engineering 50] → loot all; fail: fight "Automated turrets".
     - Blast through [Combat 55] → loot all; fail: dmg 1.5x, stay.
     - Leave.
   - Win → loot all.

**Loot** (on `loot: 'all'` or `'half'`, where half rounds every amount down and keeps every other module):

| Reward | Where it goes |
|---|---|
| credits | `ship.credits` |
| data | `ship.surveyValue`, and +1 `ship.surveys`; sold on the next dock |
| Shift Fuel | the tank, up to capacity |
| materials | the materials hold, up to `MATERIALS_HOLD` |
| modules | `ship.cargo` |
| charts | `chartSector` for every sector within 2 |

Anything that does not fit is lost, and the result line says so.

Loot (or `end: 'resolved'`) marks the anomaly resolved: `resolved = { by, time }`. It also:
- writes a history entry, for example `Capt. X salvaged Derelict research station in Asterion.`;
- asks for a save through `game.pending.dockSave = true`.

**Starting an encounter (I)** needs: undocked, no course, on the anomaly's cell, the anomaly detected and not resolved. Otherwise the log says why:
- `No anomaly here.`
- `Undock first.`
- `All stop first.`
- `Already resolved by Capt. X.`

### Rules: selling materials (limited)
- **Price:** a station buys at `floor(value / 2)` cr per unit. It is **not** raised by the station's price multiplier.
- **Never profitable to buy and resell.** Every material a station sells (`stn.materials`) must cost at least its `value`. Fix the existing exotic gas prices (6 or 10) up to at least 10. The selftest checks no material anywhere has a sell price above its lowest buy price.
- **Demand.** Each station buys at most **6 units of each material**, tracked in `stn.demand[id]`. Demand recovers 1 unit per 120 units of `universe.time`, stored as `stn.demandAt[id]`, the time of the last sale, and computed when needed (no ticking).
- **The market row** shows what the station will take: `SELL Salvaged components x3 (buys 6) 7cr each`. Pressing it sells `min(held whole units, demand)`. At 0 demand it says `<station> is not buying <material> right now.`
- **Abandoned stations** do not buy.

### Balance impact
- A danger-1 anomaly is worth about 150cr at about 2-3 turns. A danger-4 one is worth about 420cr, and the starting ship has poor odds in a danger-4 fight (Combat 16 against 50 + 32), so it pays to refit first or to escape.
- Loadouts now matter beyond flight. Sensors find anomalies and pass Sensors checks; spare power fuels Engineering and Combat; a shield helps both. This is the first reason to carry the Deflector Shield from the starting cargo.
- Shift Drives: about 1 in 40 non-start systems holds one, a lucky alternative to the 1200cr purchase. Part 4 tunes this.
- Selling materials: at most about 6 × 30 = 180cr per material per station visit for alien artifacts, and far less for gas. With 120-unit recovery, harvesting at one station is a trickle (about 8cr a minute for shift gas), so it cannot be farmed.

## Sections touched
- **New `src/anomalygen.js`**, between `galaxygen` and `world` in the module order:
  - `ANOMALY_GEN_VERSION`;
  - `CATEGORIES` table;
  - `genAnomalies(system, sector, galaxySeed, isStart)`;
  - `wreckAnomaly(system, wreck, n)`.
  - Requires only util, catalog, resources, galaxy and systemgen.
- **New `src/encounters.js`**, after `travel`: the 9 scripts as data, plus the fight choices. It requires nothing but util, if anything.
- **New `src/anomalies.js`**, after `encounters`: the engine.
  - `skills(ship)`, `chance(game, choice)`;
  - `investigateInfo(game)`, which returns `{ ok, reason, anomaly }`;
  - `startEncounter(game)`, `choose(game, n)`;
  - `anomalyAt(game, x, y)`, `knownAnomalies(game)`;
  - loot, history and death handling.
- **New `src/encounterview.js`**, after `systemview`: `drawEncounter(scr, game)` with the window, wrapped text, result lines and choices with chance %. It must fit 80 x 24.
- **`src/world.js`**: `ensureSystem` adds anomalies (new systems, and stored systems that lack them) and converts the system's unconverted wrecks.
- **`src/sim.js`**:
  - `reveal` detects anomalies;
  - `enterSystem` detects distress beacons;
  - `captainLost` adds the wreck anomaly;
  - knowledge gets `anomalies: {}`;
  - `update` does nothing while `game.encounter` is set.
  - Keep it under 400 lines: put helpers in `anomalygen.js` or `anomalies.js`, but sim must not require a later module.
- **`src/resources.js`**: `value` for every resource; `salvage`, `alien_artifacts`.
- **`src/world.js`** (`outfitStations`): material sale prices at least `value`.
- **`src/stations.js`**: `sellMaterial` with demand; market rows.
- **`src/saves.js`**: save and load `knowledge.anomalies`, defaulting to `{}`. Station `demand` and `demandAt` are saved with the stations.
- **`src/ui.js`**: map glyphs, cursor panel, legend line, help context `encounter`.
- **`src/systemview.js`**: the ANOMALIES section.
- **`src/starmaps.js`**: the anomaly count line.
- **`src/render.js`**: draws the encounter window when `game.encounter` is set.
- **`src/input.js`**: I on the bridge; while an encounter is open, keys 1-4 go to `choose`, any key closes a finished encounter, and other keys are ignored.
- **`src/controls.js`**: the I row and `I:inv`; Encounter group `1-4:choose`.
- **Tests:** new `test/anomalytest.js` (`selftestAnomalies(tmp)`), called from `test/selftest.js`. It drives encounters through `handleKey` where practical.
- **Docs:**
  - `_shared/architecture.md`: module order, anomaly data, encounter engine, knowledge;
  - `stages/01_design/references/procedural-generation.md`: the anomaly generation section;
  - `stages/01_design/references/game-design-and-balance.md`: skills, checks, damage unit, fights, reward budget, sell limits;
  - `stages/03_test/references/selftest-guide.md`.

## Acceptance (each becomes a self-test assertion)
**Generation**
- [ ] Over 300 systems (100 seeds × 3 sectors), every anomaly has all spec 6.2 properties: unique id, name, category from the 9, parent system, location in the grid, `nearId` that is a real body or null, danger 0-5, reward, status.
- [ ] All 9 categories appear across those systems, and the weights follow the sector: Ancient Ruins has more alien plus historical than Standard does.
- [ ] No anomaly shares a cell with a star, body, station or another anomaly; none is within 3 cells of a star.
- [ ] Over 300 seeds, the start system has a teaching anomaly (genuine distress or wreckage, danger ≤ 1, faintness ≤ 2, worth 100-250cr, no Shift Drive).
- [ ] The same seed gives identical anomalies, including rewards. A stored system without anomalies gets exactly what fresh generation gives.

**Discovery**
- [ ] A new captain knows no anomalies. A faint anomaly is not detected from outside `radius − faintness`, and is detected inside it. A distress beacon is detected on entering its system.
- [ ] Undetected anomalies do not appear on the System map, System listing or cursor panel. Detected ones show `?` or `!`, resolved ones `x`.

**Encounters**
- [ ] I refuses with the right reason when: not on an anomaly, docked, flying, or already resolved.
- [ ] I opens the encounter window. Game time does not advance while it is open, and only keys 1-4 act (any key closes a finished one).
- [ ] Each of the 9 scripts can be played to its end in the test: a resolved ending, and leaving.
- [ ] The derelict script: powering down the reactor first gives lower difficulties in S2 than cutting in live, and the chance shown in the window drops accordingly.
- [ ] The chance shown equals the real success rate: a forced roll at exactly the threshold passes, and one below it fails.
- [ ] The same captain making the same choices in the same anomaly gets the same results.
- [ ] Fight: Fight removes enemy hits; Escape can end it without loot and leaves the anomaly unresolved; Divert power is offered only once; Evasive halves the damage taken; a fight the player loses ends in `captainLost` with the anomaly named in the cause.
- [ ] A distress trap starts a fight; a genuine one reaches the courier scene.
- [ ] Loot grants exactly the stored reward (all or half), caps Shift Fuel and materials, puts modules in cargo, charts nearby sectors, and marks the anomaly resolved for every captain.
- [ ] Some alien, derelict or historical anomaly in a 100-seed sweep holds a Shift Drive. Looting it gives a Shift Drive that installs in the SHIFT slot.

**Wrecks**
- [ ] A captain's death creates a Wreckage anomaly in that system with the dead ship's modules and cargo. The next captain can detect it, play it and receive those modules.
- [ ] A wreck saved before Part 3 (no `anomalyId`) becomes an anomaly when its system loads.

**Market**
- [ ] A station buys at most 6 whole units of a material, at `floor(value / 2)`, and buys again only as demand recovers over time.
- [ ] No material is sold anywhere for less than any station pays for it. Abandoned stations do not buy.

**Saves and the rest**
- [ ] Anomaly knowledge, resolved state and station demand survive save and load. A Part 2 save (v3, no `knowledge.anomalies`, systems without anomalies) loads and plays.
- [ ] The encounter window fits 80 x 24. `I` and `1-4` appear in the help lines and on the Controls screen, and every help line is 78 characters or less.
- [ ] All existing checks still pass (150 before this part).

## Out of scope
- Weapons, enemy ships flying on the map, and combat outside encounters (VS-005).
- Faction reputation rewards (VS-004).
- Missions and faction clues for discovery.
- Respawning anomalies.
- Anomaly markers on the Galaxy map.
- Saving mid-encounter.
- More scene content beyond the 9 scripts (the data format allows it later).
- Mining (VS-009) and crafting (VS-010).
- Balance sweeps beyond the checks above (Part 4).

## Notes for the builder (DEVPEON)
Read these first:
- `AGENTS.md`
- `_shared/architecture.md`
- `_shared/coding-standards.md`
- `stages/02_build/CONTEXT.md`
- `stages/03_test/CONTEXT.md`

Then read every file you will change before changing it.

- **Branch:** work only on `task/VS-003-3`. Commit there after each step below, with messages starting `VS-003-3: `. **Do not merge, push, rebase or delete branches.** Claude reviews each step, and Harvey approves the merge.
- **Code style:** Node, CommonJS, zero dependencies, `'use strict'`. Source files use **CRLF line endings**: keep them CRLF when you edit. Match the existing style: 2-space indent, single quotes, short functions with a one-line comment saying why.
- **Module order** (a file may only `require` modules **earlier** in this list):
  util, screen, catalog, resources, galaxy, systemgen, galaxygen, **anomalygen**, world, pathing, sim, stations, travel, **encounters**, **anomalies**, saves, controls, systemview, **encounterview**, starmaps, ui, menus, render, input.
- **Exports:** export only what another module or a test uses.
- **File size:** keep every file under about 400 lines. `sim.js` is at 359 and `test/selftest.js` at 392, so new tests go in `test/anomalytest.js`. Split it in two if it grows past 400.
- **Randomness:** all randomness comes from `mulberry32` seeds derived from the galaxy seed and ids. Never use `Math.random` in game code. Tests can force a roll by passing a roll function or by picking seeds; do not add test-only branches to game code.
- **Text:** only ASCII characters in anything drawn on screen.
- **Check after every step:** run `node game/starship.js --selftest`. Set `VS_TRACE=1` to see stack traces. The task is done only when it ends in `SELFTEST OK`, also through `Play VoidSpace.cmd --selftest`.
- **Write-ups:**
  - `stages/02_build/output/build-notes.md`: what was built, decisions you made, checks run;
  - `stages/03_test/output/check.md`: first line `pass` or `fail`, then a table of the acceptance items above with results and the total check count.
- **If anything in this brief is unclear or does not fit the code, stop and say so** instead of guessing.
- **Steps** (one commit each):
  1. resources values and anomalygen, with generation and determinism tests;
  2. world and sim: storing anomalies, backfill, detection, wrecks, with tests;
  3. encounters data, plus the anomalies engine (skills, checks, scenes, fights, loot) with tests;
  4. encounterview, render, input and controls, with a test that plays an encounter by key presses;
  5. map glyphs and panel, System listing, Sector map line;
  6. saves (knowledge, demand, Part 2 compatibility);
  7. stations: sell limits and the exotic gas price fix;
  8. docs, build-notes and check.md.
