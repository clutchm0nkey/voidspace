# Skill: procedural generation

## How a universe's world is made (VS-003)

**The galaxy** (`genGalaxy(seed, size)` in `src/galaxygen.js`, Part 2) comes first, in this order:
1. **Density:** per sector, noise plus a pull towards the core, smoothed with its neighbours.
2. **Classification:**
   - Dead Zone where density is lowest.
   - Frontier or Uncharted on the sparse rim.
   - Otherwise weighted: Standard, Industrial, Mining, Agricultural, Nebula, Resource-Rich, rare Ancient Ruins.
   - 30% get a secondary characteristic.
   - Pirate-held sectors become Pirate Territory; a Military Alliance home becomes Military.
3. **Factions:**
   - 4–6 on 5 x 5 (6–8 on 10 x 10, 8–9 on 15 x 15). There is always a government and a pirate syndicate.
   - Homes are at least 2 sectors apart.
   - Territory grows by rounds of 4-neighbour flood fill up to a strength-based budget (about 75% of claimable sectors), so every territory is connected.
   - 35% of border sectors are contested by a neighbour.
4. **Start sector:** the most central sector held by a friendly lawful faction, made Standard, danger at most 1. The start system sits at C3.
5. **Per sector:**
   - danger;
   - resource profile (primary multipliers times secondary);
   - system skeletons at random free positions: every sector fills 50-70% of its 25 positions (13-17 systems), the more dangerous the fewer (70% minus 4 points per danger level, plus or minus 1), so dangerous space needs longer jumps and more Shift Fuel;
   - an ownership state for each system (controlled, contested, neutral, unclaimed, abandoned, hostile).

The sector's class shapes its systems through `systemOptions`: deposit profile, belt, nebula and odd-world chances, and maximum stations. These only move thresholds and never add random draws.

**Lazy systems:** a skeleton becomes a full system the first time it is needed (`ensureSystem` in `world.js`), seeded by `systemSeed(galaxy seed, system id, 0)`, then stored forever. Because the seed depends only on the id, the result is the same whenever it happens (checked in the self-test). Stations are then outfitted from the owner and sector (`outfitStations`, seeded by the system id): price multiplier, refinery, materials for sale, faction-leaning stock, Shift Drives.

`genWorld(seed)` in `src/world.js` builds the hierarchy **galaxy → sector → system**. In Part 1 that is a 1 x 1 galaxy with one sector and one system, the start. The result is stored in the save (`universe.world.galaxy`) and **never regenerated**; the flight grid is rebuilt from the stored data by `buildGrid(system)`.

`genSystem(seed, id, name, opts)` in `src/systemgen.js` makes one star system as pure data, in this order:

1. **Stars.** Configuration: single 60%, close binary 15% (`AB` at the centre), wide binary 15% (`A` + distant `B`), trinary 8% (`AB` + `C`), quaternary 2% (`AB` + `CD`). Each star has type (O B A F G K M, white dwarf D, neutron N, weighted to red dwarfs), size, temperature, luminosity, age, stability and role.
2. **Orbit bands** around the primary group: 4–10 (4–6 with a companion). Ellipses twice as wide as tall (terminal cells are tall), radii strictly increasing. Distance `au = 0.3 · 1.5^k`; zone from luminosity: inner `< 0.9·√L`, habitable `≤ 1.6·√L`, outer beyond.
3. **Companion group** on a wide outer orbit with 2 small bands of its own (S-type orbits).
4. **Band contents:** belt (primary only, never band 1, max 2, never on neighbouring bands), planet, or empty.
5. **Belts first:** thick rings (`|r − ry| ≤ 0.8`) with 3 gaps of 0.35 rad. Everything else keeps out of belts.
6. **Planets** on their band at a random angle, retried (capped) until at least 2 cells from other objects and 3 from stars. Class weighted by zone (`ZONE_CLASSES`; gas giants only from band 3 outwards); Artificial and Exotic 2% each. Characteristics from class and zone (`CLASS_INFO`): size, gravity, temperature `278·L^¼/√au − 273 + heat`, atmosphere, hazards (+ radiation in the inner zone), ice (below −20 C), biology, rings, deposits (`rollDeposits`), survey value.
7. **Moons** at fixed offsets beside their planet (gas giant 1–4, others 0–2 or 0–1).
8. **Stations** (start system 2, others 0–2) beside a planet, or on an empty band. Each has a 4-item shop.
9. **Nebula patches** in about 15% of systems (random walks, drawn when the grid is built).
10. **Designations last**, once orbit order is final: `Name A I`, `Name AB II`, `Name B I`, moons `Name A III a`, belts `Name Belt I`.

**Start guarantees** (`startReady` plus `outfitStations`):
- at least 2 working stations;
- 4 surveyable bodies, together worth at least 800cr of survey data;
- an asteroid belt;
- a gas giant with shift gas;
- a refinery;
- a Shift Drive Mk1 for sale. `genWorld` re-rolls the start system (attempt 0, 1, 2…, capped at 500) until they hold.

**Seeds:** a system's seed mixes the universe seed, a hash of the system id and the attempt number (`systemSeed` in `world.js`).

**Names from syllables:** 2–3 entries of `SYL` in `galaxy.js`, capitalised.

## Anomaly generation (VS-003 Part 3)

Anomalies are generated separately from the system (`genAnomalies(system, sector, galaxySeed, isStart)` in `src/anomalygen.js`), from their own RNG stream `systemSeed(galaxySeed, system.id, 7)` — stream 0 belongs to `genSystem`, so anomalies never change a system's output. `genSystem` and `SYSTEM_GEN_VERSION` (2) are untouched; the anomaly generator has its own `ANOMALY_GEN_VERSION` (1), stored on the system as `anomalyGen`.

1. **Count** (one seeded roll): 0: 25%, 1: 40%, 2: 25%, 3: 10%. +1 in Ancient Ruins, Dead Zone, Uncharted and Pirate Territory sectors, maximum 4.
2. **Category:** weight 1 for each of the 9 categories (`CATEGORIES`), x3 if the sector's classification is one of the category's bonus classes, x3 again for a matching secondary (x9 when both). Danger = sector danger + category offset + a seeded −1..+1, clamped to 0–5. Distress beacons are traps with 30% chance (60% in Pirate Territory).
3. **Placement:** 2–4 cells from a random body (planets, moons and belts; `nearId` that body), or with 25% chance an empty orbit-track cell (`nearId: null`). The cell must be inside the grid, free of stars, planets, moons, stations and other anomalies, and clear of stars by 3 cells. Up to 20 tries, then the anomaly is skipped.
4. **Rewards**, rolled at generation and fixed per universe: a budget of `60 + 90 x danger` cr. The category's components come first — materials count at their sell price `floor(value / 2)`, modules at `buyPrice x 0.4`, data and Shift Fuel at 1:1 (30cr a unit), charts at 100cr — and the rest becomes credits. Combat anomalies in an unlawful system (no owner, or state `hostile`) get x1.5 credits. Random module rewards never include a Shift Drive.
5. **Shift Drive rule:** alien, derelict and historical anomalies of danger 2+ hold a Shift Drive with 8% chance (Mk1, Mk2 at danger 4+), never in the start system. The drive is added **on top of** the budget.
6. **Start system:** always at least one teaching anomaly — a genuine distress beacon or a wreckage, danger ≤ 1, faintness ≤ 2, worth 100–250cr, no Shift Drive — generated first and counting toward the total. Its placement is retried, so the start system always has one.
7. **Wreck anomalies:** a dead captain's wreck becomes a Wreckage anomaly (`wreckAnomaly`) with the ship's modules and its cargo as modules, and half its credits. Its seed derives from the system seed (`systemSeed(system.seed, id, 0)`), so it is stable. Wrecks stored without an `anomalyId` (Part 2 saves) are converted the first time their system loads.
8. **Backfill:** `ensureSystem` gives a stored system without `anomalies` exactly what fresh generation gives, from the same seed.

## Rules

- **Same seed and `SYSTEM_GEN_VERSION`, same system.** Use only the seeded `rnd`/`ri`/`pick`/`weighted` inside generation. `Math.random()` is allowed only to choose a new seed in `main()`.
- **Any change to generation output bumps `SYSTEM_GEN_VERSION` (now 2), `GALAXY_GEN_VERSION`, or — for anomalies only — `ANOMALY_GEN_VERSION` (now 1).** Anomaly changes never bump `SYSTEM_GEN_VERSION`; systems are never regenerated to change anomalies. Stored systems keep the version that made them, so old universes stay as they were.
- **Order matters.** Adding a random call early changes every later result. Add steps at the end of their phase, and bump the version.
- **Always cap retry loops.** Never `while (!placed)`.
- **Guarantee playability, then prove it on 300 seeds.** `test/systemstest.js` sweeps 300 start systems and 300 free systems for every structural rule (parentage, numerals, zones, one object per cell, planets on their tracks, belt gaps passable).
- **Designations never change** after generation. Knowledge changes what a captain *sees*, never the name.

## Bad practices

- Generation that depends on frame timing or the player's actions.
- Unbounded loops looking for "a valid spot".
- Hand-placing content in one seed and assuming it exists elsewhere.
- Regenerating a stored system "to fix it": that silently changes a player's world.
