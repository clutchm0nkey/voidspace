# Brief: VS-003 Part 2 Galaxy, sectors, factions and Shift travel

Task: VS-003-2    Branch: task/VS-003-2    Date: 2026-12-07    Type: feature (part 2 of 4)
Epic plan: `stages/01_design/output/VS-003-plan.md`. Spec: `external docs/TASK-VS-003.txt` (sections 2, 3, 5, 7, 8, 9, 10, 12).
Spec requirements covered: 001–006, 010 (harvesting), 011, 012, 015 (galaxy and sector levels), 016–019, 020–023.

## What and why
Part 1 gave every universe one fully orbital star system. Part 2 builds the galaxy around it and gives the player a reason and a way to leave:
- A grid of **sectors**, each a small grid of **star systems**.
- **Factions** that own territory.
- **Sector classifications** that decide what each region is rich in.
- The **Shift Drive**, a new ship module that jumps between systems by burning **Shift Fuel**.

This completes the spec's core loop: explore the start system, earn credits, get a Shift Drive and fuel, jump out, and discover new regions and factions. Anomalies and salvage (Part 3) and balance sweeps (Part 4) come next.

## Player experience

**New Universe** asks for a universe name, a captain name and then a **galaxy size**: Small 5 x 5 (default), Medium 10 x 10 or Large 15 x 15 sectors. Each sector holds a 5 x 5 grid of system positions; some are empty.

**Five views**, all reachable from the game (help line and controls updated):

| Key | View | Purpose |
|---|---|---|
| 1 | Bridge | as today |
| 2 | System map | flight, as Part 1 |
| 3 | System listing | orbital tree, as Part 1 |
| 4 | **Sector map** (new) | the systems of the current sector; pick a jump destination |
| 5 | **Galaxy map** (new) | all sectors; faction territory, classifications, danger; pick a destination sector |

Sector map (illustrative, 80 x 24):
```
 SECTOR C3  Kazemon Reach    Mining Frontier   Hegemony   danger 2 |  Vexan
      A    B    C    D    E                                        |  M-type red dwarf
   +----+----+----+----+----+                                      |  Hegemony controlled
 1 | .  | sH | .  | .  | ?  |                                      |  explored
   +----+----+----+----+----+                                      |
 2 | .  | .  | sH | .  | .  |                                      |  Distance 3.2
   +----+----+----+----+----+                                      |  Jump cost 4 SF
 3 | sH | .  |[@H]| .  | s= |                                      |  REACHABLE
   +----+----+----+----+----+                                      |  Enter: jump
 4 | .  | sH | .  | s- | .  |
   +----+----+----+----+----+
 5 | .  | .  | sP | .  | .  |
   +----+----+----+----+----+
 @ you  s system  ? unknown  . empty   H P...: owner  = contested  - unclaimed
```
Galaxy map: the same grid, one cell per sector. Each cell has two characters: the owner letter and a feature mark (`$` resource-rich, `!` dangerous, `R` ruins, `~` nebula). Unknown sectors show `..`. Everything has a legend line, and nothing is told apart by colour alone.

**Jumping:**
1. Open the Sector map (or the Galaxy map, then a sector).
2. Put the cursor on a known system.
3. The side panel says whether it is reachable, or why not: no Shift Drive, drive offline, drive damaged, out of range, not enough Shift Fuel, docked, flying a course, or unknown destination.
4. Press Enter and confirm with Y. The ship arrives at the edge of the destination system and holds there.

Jumping takes a moment of universe time and is logged.

**Getting a Shift Drive and fuel** in the start system:
- A start-system station always sells a **Shift Drive Mk1**, priced so it takes a few survey runs and some selling (about 900cr; a new captain has 400cr plus two spare modules).
- Every working station sells **Shift Fuel**.
- The start system's gas giant with exotic gas can be **harvested** with the fuel scoop once surveyed.

## Design details

### Galaxy generation (`genGalaxy`, new module `src/galaxygen.js`)
Order (spec section 11):
1. **Identity:** id, name, seed, size, generator version.
2. **Sectors** with a seeded density field, so star density varies regionally (dense core, sparse rim, empty voids).
3. **Classification** (primary + optional secondary) from position and density. For example: Dead Zone and Uncharted at the rim, Nebula in patches, Ancient Ruins rare.
4. **Resource profiles:** per-resource multipliers from the classification. These feed `rollDeposits`, which already accepts a profile.
5. **Factions:**
   - 4–6 factions on a 5 x 5 galaxy, more on bigger ones. Classifications are drawn from the spec list.
   - Each faction has a name, government, strength, economy, resource interests, attitude to the player and home sector.
   - Territory grows by rounds of flood fill weighted by strength, so territories are connected.
   - Where two factions meet, sectors become **contested**. Weak regions stay **unclaimed**. Pirate Syndicates take frontier gaps.
6. **System skeletons** per sector: position in the 5 x 5 grid, name, seed and **ownership state** (controlled, contested, neutral, unclaimed, abandoned, hostile). Their count comes from density and classification.
7. **The start:** a Standard sector near the centre, owned by a friendly major faction, danger 0–1. Its start system is generated in full with Part 1's guarantees, plus:
   - a station selling Shift Fuel;
   - a station with a Shift Drive Mk1 in stock.

**Lazy detail:** a system's orbits and bodies are generated the first time a captain enters it, or looks at its listing once it is explored. The result is then stored in the save forever, with the generator version (plan decision 6). Classification shapes the system only through options that do not change Part 1's random sequence: profile, nebula chance, belt chance, artificial/exotic chance. A Standard system with the same seed is identical to Part 1's.

Ownership is stored per sector, per system and per station. It can change later without regenerating anything (spec 5.4, FR-022).

### Exploration states (per captain, spec 9.1)
| Level | Unknown | Detected | Charted | Explored | Surveyed |
|---|---|---|---|---|---|
| Sector | not shown | exists (`??`) | classification, owner, danger, system positions | visited | - |
| System | not shown | position and name | owner, star configuration | visited (orbits charted) | every body surveyed |

- **At the start:** the start sector is explored, and its systems are detected and their owners known. The 8 neighbouring sectors are detected.
- **Entering a sector** charts it and detects its neighbours.
- **Charts can be bought:** stations sell **sector charts** (100cr), which chart every sector within 2 of the station's sector.

### Shift Drive and Shift Fuel
- **New slot `SHIFT`** (code `SD`) holds the Shift Drive. It is drawn on the ship art and listed on the bridge.
- **Shift Drive** Mk1–Mk3:

  | | Mk1 | Mk2 | Mk3 |
  |---|---|---|---|
  | Range (grid units) | 4 | 7 | 11 |
  | Fuel use (multiplier on distance) | 1.0 | 0.8 | 0.6 |
  | Power | 2 | 3 | 3 |

  Base price 900cr. Upgrades work like any module.
- **Distance:** galaxy-wide grid position, (sector x · 5 + system x, sector y · 5 + system y), Euclidean. Cost = ⌈distance · fuel use⌉ Shift Fuel, minimum 1. Inter-sector jumps work the same way, just further.
- **Shift Fuel tank:** `ship.shiftFuel`, capacity 8, separate from normal fuel. Shown on the HUD as `SF n/8`.
- **The drive can be damaged:** an asteroid impact while hull is below 50% has a 10% chance to damage it. A hull repair at a station fixes it. A damaged or unpowered drive cannot jump, and the reason is shown.
- **Three ways to get Shift Fuel** (FR-018):
  1. **Buy** at stations: 30cr a unit. Higher in dangerous or hostile space; none at abandoned stations.
  2. **Harvest:** hold within 2 cells of a gas giant that has an exotic-gas deposit and that you have surveyed, with the fuel scoop on. You gain `0.1 × scoop level` units a second. A purely time-based, free route.
  3. **Refine (craft):** a station **refinery**, found in Industrial, Mining and Military sectors, makes 2 Shift Fuel from 3 *exotic gas* or 1 *rare fuel material*, plus a 10cr fee. Those materials are sold cheaply at markets in sectors rich in them, and later come from salvage (Part 3) and mining (VS-009).
     - The ship gets a small **materials hold** (`ship.materials`, 20 units) for them.
     - This is the single fixed recipe agreed for now (decision 3).

### Factions in play (deliberately light; diplomacy is VS-004)
- The station market's stock leans to the owner's character. Military means shields and reactors, Corporate means engines and nav, Scientific means sensors. Shift Drives are stocked by Government, Corporate and Military stations.
- **Prices:** pirate and hostile-owned stations charge +50%. Danger adds +5% per level. Abandoned systems have no working station.
- Attitude and danger are **shown**, and stored for VS-004/VS-005, but there is no combat or reputation yet.

### Save format
- `SAVE_VERSION` 3. Part 1 universes (version 2) are removed at start-up by the existing `removeOldUniverses`. See question 1.
- The world adds `galaxy.sectors` (full grid), `galaxy.factions` and system skeletons.
- Captain knowledge adds `sectors` and system states.
- The ship adds `shiftFuel`, `materials` and the `shift` slot.

### Balance impact
- A new long-term credit sink (drive 900cr, fuel 30cr/unit) gives surveys a purpose beyond module upgrades.
- Start-system surveys are worth about 500–900cr. Getting a drive should take one or two survey rounds plus selling a spare module.
- Harvesting is free but slow. Refining is cheapest in the right sectors, which rewards geography (spec 7.2).

## Sections touched
New modules:
- `src/galaxygen.js` (sectors, classifications, profiles, factions, territory, skeletons)
- `src/travel.js` (distance, jump checks with reasons, jump, arrival)
- `src/stations.js` (station services moved out of `sim.js`, which is at 364 lines, plus Shift Fuel, refinery and charts)
- `src/starmaps.js` (Sector and Galaxy map views)

Changed modules:
- `world.js`: `genWorld` uses galaxygen; lazy `ensureSystem`
- `systemgen.js`: generation options, no change for Standard
- `catalog.js`: SHIFT slot, Shift Drive
- `sim.js`: harvesting, drive damage, knowledge levels
- `saves.js`: v3
- `menus.js`: galaxy size step
- `ui.js`: HUD shift fuel, ship art
- `controls.js`, `input.js`, `render.js`

Docs: architecture, procedural generation, balance, pathfinding (none expected), selftest guide.

## Acceptance (each becomes a self-test check)
- [ ] Galaxies generate at 5 x 5 (default), 10 x 10 and 15 x 15 from the New Universe flow. Custom sizes work in code.
- [ ] Every sector has a unique id, coordinates, name, classification, resource profile, owner or ownership state, danger and its own system grid with empty positions.
- [ ] Sectors are not uniform: over 100 seeds, system counts vary with density, and several classifications and both rich and sparse regions occur in every galaxy.
- [ ] Classification shapes resources: across many systems, deposits of a sector's favoured resources are more common than in Standard sectors.
- [ ] Factions: 4+ per 5 x 5 galaxy, each with the spec's properties. Each faction's territory is connected. Contested sectors only occur where two factions border. Every system has an owner or an alternative ownership state.
- [ ] Ownership can be changed in data without regenerating (a test changes a system's owner, saves, loads and sees it kept).
- [ ] Galaxy and Sector maps render at 80 x 24 with a legend. Larger galaxies scroll. Unknown, detected, charted and explored places look different.
- [ ] Without a Shift Drive, no jump is possible, and the reason is shown.
- [ ] Each refusal reason is reported: offline, damaged, out of range, not enough fuel, docked, flying, unknown destination.
- [ ] A jump consumes the stated Shift Fuel. The ship arrives at the edge of the destination system, which is then generated, stored and explored. The ship can fly there normally and jump back.
- [ ] A revisited system is identical (bodies, designations, station stock changes kept). Lazy generation produces the same system whenever it happens.
- [ ] Shift Fuel can be bought, harvested at a surveyed exotic-gas giant, and refined from materials at a refinery.
- [ ] The start system has a station selling Shift Fuel and a Shift Drive Mk1, for every seed over 300 seeds.
- [ ] The same seed reproduces the same galaxy: sectors, factions, skeletons and lazily generated systems.
- [ ] A new captain inherits the world (ownership, stored systems, wrecks) but none of the dead captain's knowledge.
- [ ] Version-2 universes are removed at start-up (if question 1 is answered that way).
- [ ] All existing checks still pass.

## Out of scope
- Anomalies, wreck salvage, a Shift Drive found in anomalies (Part 3).
- Generation sweeps and price tuning across hundreds of seeds (Part 4).
- Diplomacy, reputation, missions, combat, patrols (VS-004 onwards).
- Mining beyond Shift Fuel harvesting (VS-009).
- General crafting (VS-010).

## Questions for Harvey
1. **Part 1 universes:** they have a 1 x 1 galaxy and can't grow a galaxy around them cleanly, because system and body ids would change. Remove them automatically like last time (recommended), or keep them listed but not loadable?
2. **Galaxy size at New Universe:** a third step choosing Small / Medium / Large, Small preselected. OK?
3. **Shift Fuel paths:** buy (30cr), harvest at surveyed exotic-gas giants (free, slow), refine at sector refineries from cheap materials. OK, or should harvesting give raw gas that must be refined?
4. **Shift Drive in the start system** for about 900cr: is that the right first milestone, or should it be harder (for example, only Mk1 in stock and priced 1200cr)?
