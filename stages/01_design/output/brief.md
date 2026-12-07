# Plan: VS-003 Procedural galaxy and star systems

Task: VS-003    Branch: task/VS-003 (planning)    Date: 2026-12-07    Type: feature (epic)
Source: `external docs/TASK-VS-003.txt` (feature specification, 33 functional requirements, 32 acceptance criteria).

## What and why
Today a universe is one flat 120 x 60 map of stars, planets, stations, asteroid fields and nebulae scattered by random walks. The spec replaces that with a **hierarchy**: Galaxy → Sector → Star system → Orbits and bodies → Points of interest, with factions, regional resources, anomalies, and **Shift Drive** travel as the progression gate between systems. Its one non-negotiable rule: a star system is an explicit orbital hierarchy (every planet orbits an identified star or star group, every moon a planet), shown clearly in ASCII, with stable names derived from the parent (`Asterion A III b`).

This is the largest change since the prototype. It is planned as **one epic delivered in four parts**, each on its own branch, each leaving the game playable and fully self-tested.

## How it fits the current game

The flight game stays. You still never steer directly: you plot waypoints and the ship flies itself on a grid, with A* routing, fog of war, fuel, hull, power and modules. What changes is the ground it flies over and what lies beyond it.

| Today | After VS-003 |
|---|---|
| One flat 120 x 60 map per universe | Each **star system** is a 120 x 60 flight grid, laid out by its orbits |
| Stars and planets scattered at random | Star(s) at the centre, planets on **ordered orbit tracks**, moons beside their planet, asteroid belts as rings with gaps |
| Planets named `Kazetor II` with no meaning | Formal designations by orbit order: `Asterion A I`, `A II`, circumbinary `Asterion AB I`, moons `Asterion A III a` |
| Nav map is the only map | **Five views:** Bridge, System map (flight), System listing (orbital tree), Sector map, Galaxy map |
| Nowhere to go beyond the map | Other systems and sectors, reached by **Shift Drive** jumps that burn **Shift Fuel** |
| Stations are neutral shops | Stations, systems and sectors belong to **factions** (or are neutral, disputed, unclaimed, abandoned) |
| Wrecks stored as data only | Wrecks become **Wreckage anomalies** that later captains can find and salvage |

### System map (Part 1)
```
                 :  :  :  :  :  :  :  :  :  :  :  :  :
             :  :                                     :  :
          :          :  :  :  :  o  :  :  :  :           :
        :         :                             :          O    <- gas giant, outer band
       :        :          :  :  :  :  :          :         :      with moons c c
       :       :        :      #       :    o      :        :
       :       %  %  %  :        *        :  %  %  % <- belt :  (gaps let ships through)
       :        :        :    o        :          :         :
        :         :         :  :  :  :          :          :
          :          :  :  :  :  :  :  :  :  :           :
             :  :                                     :  :
                 :  :  :  :  :  :  :  :  :  :  :  :  :
```
Illustrative only. Orbits are ellipses twice as wide as tall (terminal cells are tall). The **System listing** view shows the same system as the spec's orbital tree, which is where parentage is unambiguous:
```
ASTERION  (single star, Hegemony controlled, danger 1)
  Asterion A                 G-type main sequence
  01 inner   Asterion A I    Volcanic    surveyed
  02 inner   Asterion A II   Barren      charted
  03 habit.  Asterion A III  Oceanic     charted   2 moons
               Asterion A III a   Ice moon
               Asterion A III b   Barren moon
  04 belt    Asterion Belt I  (rocks: metals, minerals)
  05 outer   Asterion A IV   Gas giant   unknown    rings
  Stations   Kazetor Dock (orbits Asterion A III)
```
Selecting a line moves the map cursor to that body.

## Key design decisions (recommendations)

1. **Keep the flight engine; change the ground.** A system's flight grid is drawn from its orbital data: star(s) at the centre, orbit tracks as a passable `:` tile, planets on their tracks at a fixed angle, moons one or two cells from their planet, belts as rings of `%` asteroid tiles with gaps (so tactical nav routes through and basic nav takes damage, exactly as asteroid fields work today). The fuel scoop, nebulae, docking, surveys and A* all keep working unchanged.
2. **Static orbits.** Bodies do not move. The spec explicitly does not require orbital mechanics, and moving targets would break waypoint planning.
3. **One naming scheme, always with the star letter.** Stars `Asterion A`, `Asterion B`; planets get the numeral of their orbit order around their parent: `Asterion A I`, `A II`...; circumbinary planets use the pair `Asterion AB I`; moons add lowercase letters `Asterion A III a`. Belts are named separately (`Asterion Belt I`) and do not take a planet numeral. Numerals are assigned only after the orbit order is final and never change. This matches the spec's own examples and stays unambiguous if a companion star is found later.
4. **Multiple stars:** single (about 60%), binary (30%), trinary (8%), four or more (2%). A *close* pair sits at the centre with circumbinary (P-type) planets; a *wide* companion sits on an outer band with its own small S-type orbits. Each planet stores its parent (a star or a star group).
5. **Orbit position drives the body.** Each system has 4–10 bands. With the star's luminosity they split into inner / habitable / outer zones, which weight planet class (volcanic and barren inside, oceanic and habitable in the zone, gas giants and ice outside), temperature, atmosphere and ice. Rule-based, not physics.
6. **Generate the skeleton up front, the detail when first needed, then keep it.** At universe creation: galaxy, sectors, classifications, factions and each system's position and star configuration. A system's full detail (orbits, bodies, deposits, anomalies) is generated from its own seed the first time it is detected or visited, **then stored in the save and never regenerated**. Each stored system records the generator version that made it. This satisfies the spec's persistence and reproducibility rules and keeps a 15 x 15 galaxy's save small.
7. **Knowledge is per captain; the world is per universe.** The universe holds what exists (bodies, deposits, anomalies, ownership). Each captain holds what they know: an exploration state per sector, system, body and anomaly (Unknown, Detected, Charted, Explored, Surveyed) plus their charts of systems they have flown in. A new captain inherits the world but not the knowledge, as in VS-001.
8. **Shift travel is a module.** A new `SHIFT` slot takes a Shift Drive (Mk1–Mk3: range, fuel use, power draw). Shift Fuel is a separate tank. A jump is chosen on the Sector or Galaxy map, needs the drive powered, enough fuel, the ship undocked and not flying a course, and lands at the edge of the destination system. Unreachable destinations say why (no drive, out of range, not enough fuel, drive damaged).
9. **Shift Fuel's three paths, kept small:** *buy* at stations; *harvest* with the existing fuel scoop while holding next to a gas giant that has exotic gas; *craft* at a station refinery from Exotic Gas or Rare Fuel Material in the hold. The refinery is a single fixed recipe, a placeholder until real crafting (VS-010).
10. **Resources are data now, mining later.** Bodies and belts get deposits from the sector profile and their own class. Surveys reveal them. Extraction mechanics wait for VS-009, except what Shift Fuel needs.
11. **Factions are generated and shown, not yet political.** 4–6 factions grow connected territories from home sectors. Borders become disputed, frontier and pirate sectors fill the gaps. In VS-003, ownership is stored per sector, system and station (and can change later without regenerating), shown on the maps, and affects only station stock and danger. Diplomacy and war are VS-004 and VS-005.
12. **Terminal limits.** A 5 x 5 galaxy or sector grid fits 80 x 24 with a legend. Medium (10 x 10) and Large (15 x 15) maps scroll with the cursor. Glyphs are ASCII only, and never told apart by colour alone.

## Delivery: four parts

| Part | Branch | Delivers | Playable result |
|---|---|---|---|
| **1 Star systems** | `task/VS-003-1` | Hierarchical world model and save format v2; star system generation: stellar configuration, orbit bands, planets, moons, rings, belts, stations, naming, zone-driven characteristics, deposits; system map drawn from orbits; System listing view; surveys reveal body details | A new universe is one fully orbital starting system |
| **2 Galaxy, sectors, factions and Shift travel** | `task/VS-003-2` | Galaxy and sector grids (configurable size, 5 x 5 default), sector classifications and resource profiles, faction territories and ownership states, Sector and Galaxy map views, Shift Drive module, Shift Fuel (buy, harvest, refine), jumps between systems and sectors, exploration states, lazy system generation on arrival | Play the whole spec loop except anomalies |
| **3 Anomalies, discovery and salvage** | `task/VS-003-3` | Nine anomaly categories placed on orbits and bodies, hidden until scanned, investigate for rewards and risks (salvage, Shift Fuel, data, modules including a Shift Drive, hull damage); dead captains' wrecks become Wreckage anomalies; resource discovery through scanning and surveys | Exploration objectives everywhere |
| **4 Validation and balance** | `task/VS-003-4` | Generation sweeps over hundreds of seeds checking every structural and progression rule; tuning of prices, fuel, ranges and frequencies; the spec's acceptance list run end to end | VS-003 complete against the spec |

Each part is designed, approved, built and tested through our pipeline like any task. Parts 2–4 each get their own brief before they start; this plan fixes their scope.

### Requirement coverage

| Part | Spec functional requirements |
|---|---|
| 1 | 007, 008, 009, 010 (belts and deposits as data), 015 (system level), 020 and 021 (for systems), 024–033 |
| 2 | 001–006, 010 (harvesting), 011, 012, 016–019, 020 and 021 (galaxy and sectors), 022, 023 |
| 3 | 013, 014, 015 (discovery) |
| 4 | Validates all 33; owns the progression acceptance items (viable start, Shift Fuel always obtainable, multiple routes to a Shift Drive) |

## Part 1 in detail (the next build)

### Player experience
- **New Universe** works as today and creates a universe whose world is one generated star system (the galaxy and sector layers exist in the data but hold just this system until Part 2).
- The nav map becomes the **System map**: orbit tracks, planets on them, moons beside planets, belts with gaps, star(s) in the middle, stations orbiting their parent. The cursor panel shows the body's formal designation, class, parent, orbit and zone, plus what the captain knows.
- New view **3 SYSTEM** (key `3`): the orbital listing above. Up/Down selects a body, Enter shows it on the System map. Bodies the captain has not detected are listed as `uncharted body` without details.
- **Surveys** (flying onto a planet or moon, as today) now reveal class details and deposits, and survey pay depends on the body (a gas giant pays more than a barren rock).
- Everything else plays as now: refit, market, fuel scoop near stars, asteroid damage, docking, saving, death and new captains.

### Data model (save format v2)
- `universe.world.galaxy`: `{ generator, size: { w, h }, sectors: [ { id, x, y, name, systems: [ { id, gx, gy, name, seed, stars, generated: { version, bands, bodies, stations } } ] } ] }`. In Part 1: 1 x 1 galaxy, 1 sector, 1 system.
- Body: `{ id, kind: planet | moon | belt | ring | station, parentId, band, designation, class, size, gravity, atmosphere, temperature, hazards, deposits, biology, x, y }`. Stars: `{ id, designation, type, size, temperature, luminosity, age, stability, role }`.
- Captain knowledge: `knowledge: { systems: { [id]: { state, charts } }, bodies: { [id]: state } }`. `charts` replaces today's single `known` grid.
- `SAVE_VERSION` becomes 2.
- **Old universes (version 1) cannot be converted**, because their worlds have no orbits to map onto. They stay listed in Load Universe as `made with an older version`, cannot be loaded, and can be deleted (see question 2).

### Generation rules (Part 1)
- Each system: seeded by `(universe seed, system id)`. Order: stars → orbit bands → assign bodies to bands (some empty) → moons and rings → belts → stations → final orbit order → designations → characteristics from zone and star → deposits.
- 4–10 bands. At most one planet per band, unless a belt shares it. Planets on bands ≥ 2 cells apart on screen; moons and labels never overlap.
- Planet classes: Terrestrial, Desert, Oceanic, Ice, Volcanic, Gas Giant, Toxic, Barren, Habitable, Artificial, Exotic (the last two rare).
- **The starting system always has:** at least one station (the start), at least 4 surveyable bodies, an asteroid belt, and a gas giant with exotic gas (needed for Shift Fuel harvesting in Part 2).
- Generation changes the world for every seed, so the "same seed gives the same galaxy" rule restarts at version 2. The new rule is that the same seed and generator version give the same system. Recorded in `procedural-generation.md`.

### Sections touched
New modules `src/systemgen.js` (stars, orbits, bodies, naming, characteristics) and `src/resources.js` (resource catalog and deposit rules). Reworked `src/galaxy.js` (the world hierarchy; the old random-walk generator is retired), `src/sim.js` (current system, knowledge, surveys), `src/saves.js` (v2, version-1 handling), `src/ui.js` (system map glyphs, cursor panel), `src/render.js` and `src/input.js` (System listing view), `src/controls.js` (new keys). Docs: `architecture.md`, `procedural-generation.md`, `pathfinding.md` (orbit tile costs), `game-design-and-balance.md`.

### Part 1 acceptance (each becomes a self-test check)
- [ ] A new universe contains a hierarchical world (galaxy → sector → system) saved as format v2.
- [ ] Every system has 1–4 stars with type, size, temperature, luminosity, age, stability and role.
- [ ] Every system has ordered orbit bands; empty bands are allowed; no two planets share a band.
- [ ] Every planet has a parent star or star group, and every moon a parent planet. Checked over 300 seeds: no body without a valid parent.
- [ ] Close-pair systems have circumbinary planets named `AB`; wide-companion systems have S-type planets around the companion named `B`.
- [ ] Planet numerals follow orbit order around each parent (I, II, III...); moon letters follow (a, b, c...); belts don't take numerals. Checked over 300 seeds.
- [ ] Designations never change: identical after save and load, and after the knowledge state changes.
- [ ] Planet class, temperature and ice follow the zone (no volcanic worlds in the outer zone, no gas giants innermost, over 300 seeds).
- [ ] Belts sit on a band, contain deposits, and always leave a gap A* can route through.
- [ ] The System map draws stars, tracks, planets, moons, belts and stations with no two objects in one cell, and every body sits on its band's track.
- [ ] The System listing shows the orbital tree in order with correct parentage, fits 80 x 24, and scrolls for big systems.
- [ ] Undetected bodies show no details; surveying a body reveals its class details and deposits for that captain only.
- [ ] The starting system guarantees hold over 300 seeds.
- [ ] The same seed and generator version give an identical system.
- [ ] A version-1 universe is listed as made by an older version, cannot be loaded, and can be deleted.
- [ ] All existing VS-001 behaviour still passes (menus, saves, death, new captain, options, controls).

### Out of scope for Part 1
Galaxy and sector maps, factions, Shift travel and fuel (Part 2). Anomalies and wreck salvage (Part 3). Mining, crafting, diplomacy, combat (VS-004 and later in the spec's list).

## Effect on the existing plan
- **"VS-003 Wrecks and salvage" is absorbed into Part 3.** Dead captains' wrecks become Wreckage anomalies, using the wreck data VS-001 already stores.
- The spec's suggested future tasks (VS-004 diplomacy to VS-014 scanning equipment) keep their numbers if the parts use `VS-003-N` branches (question 1).

## Open questions for Harvey
1. **Branch numbering:** use `task/VS-003-1` … `task/VS-003-4` for the parts (recommended: keeps the spec's VS-004 to VS-014 numbers intact; the git skill gets a one-line update to allow a part suffix), or take the next free numbers `VS-003` to `VS-006`?
2. **Old universes:** version-1 universes can't be converted. OK to keep them listed as "made with an older version", deletable but not loadable (recommended), or remove them automatically?
3. **Shift Fuel crafting:** OK with a single fixed station-refinery recipe as a stand-in until real crafting (VS-010)?
4. **Wrecks and salvage** folded into Part 3 as Wreckage anomalies: agreed?
