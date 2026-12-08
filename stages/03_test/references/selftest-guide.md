# Skill: headless testing (`--selftest`)

## What it does today

`node game/starship.js --selftest` runs `game/test/selftest.js` without a terminal, in ten parts. The test file `require`s the modules in `game/src/` directly, so it can reach anything a module exports:

**`selftestNavigation`** (seed 12345)
1. Basic nav refuses an over-long leg; refit to a Tactical Navigator moves the old one to cargo.
2. Plot waypoints along an A* path to the nearest other station, engage, simulate `update(game, 0.05)` until arrival; check survival, position and auto-dock.
3. Power: an overloaded loadout is detected; switching modules off fixes it. Prints the map and bridge as text.

**`selftestShell`** (menus, saves, universes; all driven through `handleKey` presses)
- Main menu, name entry, New Universe, folder naming.
- Save/load round trip (whole serialized universe compared), mid-flight load arriving where the original does, `.prev` backup.
- Options menu: pause, controls, autosave toggle, save, quit with and without saving.
- Death: registry, wreck, history, forced save; new captain in the same universe; dead captains never load.
- Continue, Load Universe, unreadable saves, delete, a 30-universe scrolling list.
- Every key the game reacts to is in `CONTROLS`; all screens render at 80x24; help lines fit.
- The real `~/.voidspace` folder is snapshotted before and compared after.

**`selftestSystems`** (`game/test/systemstest.js`, VS-003 Part 1)
- 300 start systems and 300 free systems: star data, ordered bands, parentage, numerals, zone rules, one object per cell, planets on their tracks, belt gaps passable (and sealed when filled), start guarantees, determinism.
- World hierarchy and save format v2; designations stable through knowledge changes and save/load; per-captain surveys.
- System listing: uncharted bodies hide their names, surveyed bodies show details and deposits, Enter jumps to the map, fits 80x24 and scrolls.
- Version-1 universes removed at start-up, unreadable ones kept.

**`selftestGalaxy`** (`game/test/galaxytest.js`, VS-003 Part 2)
- 100 galaxies: sector properties, ownership states, connected faction territory, contested only on borders, non-uniform; all three sizes and a custom 3 x 7; same seed gives the same galaxy.
- Classification shapes resources (Mining vs Standard rare metals); lazy generation is order-independent.
- Knowledge at the start; Galaxy and Sector maps (including 15 x 15 scrolling).
- Every jump refusal reason; a confirmed jump, arrival outside the orbits, flying there, jumping back to an unchanged system.
- Shift Fuel bought, raw shift gas harvested then refined, shift gas synthesised from exotic gas; sector charts; drive damage and repair; rescue tow from a station-less system.
- Ownership changes survive save/load; a new captain inherits the world, not the charts; version-2 universes removed.

**`selftestAnomalies`** (`game/test/anomalytest.js`, VS-003 Part 3, generation and storage)
- 100 seeds x 3 sectors: every anomaly has all its properties (unique id, name, one of the 9 categories, grid cell, real `nearId` or null, danger 0-5, faintness, uint32 seed, trap only on distress, reward, null status); no shared cells, none within 3 of a star; all 9 categories appear and follow the sector weights (Ancient Ruins vs Standard).
- 300 seeds: the start system always holds a teaching anomaly (genuine distress or wreckage, danger ≤ 1, faintness ≤ 2, 100-250cr, no Shift Drive).
- Determinism: the same seed gives identical anomalies including rewards; `genAnomalies` never mutates the system and `SYSTEM_GEN_VERSION` stays 2; a stored system with its anomalies deleted gets exactly what fresh generation gives.
- Resource values; `salvage` and `alien_artifacts` exist and never appear in deposits.
- Detection: a new captain knows nothing; a faint anomaly is detected inside `max(1, radius − faintness)` and not outside it; a distress beacon is detected on entering its system.
- Wrecks: a death creates a Wreckage anomaly with the ship's modules, cargo as modules and half the credits; the next captain detects it; a Part 2 wreck without `anomalyId` becomes an anomaly on load.

**`selftestEncounters`** (`game/test/encountertest.js`, Part 3, the engine)
- `investigateInfo` refuses docked, flying, no anomaly, undetected, resolved; each of the 9 scripts plays to a resolved end (combat via its win result) and can be left unresolved; the same choices give the same results.
- Checks: the shown chance equals `clamp(101 + skill − difficulty)`, a forced roll at the threshold passes and one below fails, the `scanned` flag lowers later checks by 15, the derelict's `live` flag makes S2 checks +20 harder, and 3000 unforced seeded checks match their shown chance.
- Fights: enemy hits and attack, Fight removes a hit, the kill loots and resolves, Divert raises absorb once (cap 0.9), a successful evade halves one attack, Escape ends without loot, a lost fight calls `captainLost` with the anomaly named; death mid-result ends the captain without looting or resolving.
- Loot: exactly the stored reward, modules to cargo, charts nearby, Shift Fuel and materials capped with a "lost for lack of room" line, half keeps modules 0, 2, 4..., resolved for every captain; a 100-seed sweep finds a Shift Drive in an alien/derelict/historical anomaly, loots it and installs it in the SHIFT slot.

**`selftestEncounterKeys`** (`game/test/encountertest2.js`, Part 3, window and keys via `handleKey`)
- I on the bridge opens the window on a real start-system anomaly; the window fits 80 x 24 (and a larger terminal), has bordered rows, no null/undefined, the name, danger, turn, hull bar, wrapped text and chances; only 1-4 act and time does not advance while open; any key closes a finished one; the distress script resolves by keys, lists its reward, and the autosave waits for the window and fires as soon as it closes.

**`selftestMaps`** (`game/test/maptest.js`, Part 3)
- Undetected anomalies are absent from the System map, cursor panel and listing; detected ones draw `?` (danger ≤ 2) or `!` (danger ≥ 3), resolved ones `x`; the cursor panel describes the anomaly and who resolved it; the legend line `? anom ! danger x empty`; the System listing ANOMALIES section with Enter to the map; the Sector map known/resolved line.

**`selftestSaves`** (`game/test/savetest.js`, Part 3)
- Anomaly knowledge, the resolved stamp and station `demand`/`demandAt` survive save and load; a save made while an encounter is open does not store `game.encounter`.
- A Part 2 save (v3, no `knowledge.anomalies`, systems without anomalies) loads with `{}`, regains exactly the anomalies fresh generation gives, converts a wreck without `anomalyId`, detects beacons on `reveal` and plays for a few seconds without error.

**`selftestMarket`** (`game/test/markettest.js`, Part 3)
- A station buys at most 6 whole units at `floor(value / 2)` regardless of `priceMult`; demand recovers 1 per 120 units of universe time and never exceeds 6; fractional units are not sold; the market row format; materials with no whole unit get no row; abandoned stations do not buy; a sweep of 40 galaxies finds no station selling a material below its resource value (the exotic gas price fix).

Set `VS_TRACE=1` to print the stack trace of a failure.

Any failed `assert` throws; the temp folder is removed, `FAIL: ...` is printed and the exit code is 1. Success ends with `SELFTEST OK`.

## Saves in tests

- Every test state uses `newState({ dataDir: <temp folder>, rnd: mulberry32(...), now: <fake clock> })`. Never the default data folder.
- The fake clock adds a second per call, so "newest first" ordering is deterministic.
- `press(state, key)` = `handleKey` + `processPending` + `render`, exactly what `main` does per key. `type(state, text)` types characters.

## Why it works

- Fixed seeds make every run identical.
- Time comes in only through `dt`, so the test simulates minutes in milliseconds.
- `render(...).toPlain()` turns the screen into text, so UI can be checked without a terminal.
- Driving through `handleKey` tests what a player can actually do, not just internal functions.

## Writing a new assertion

- One `assert(condition, 'readable behaviour')` per acceptance item in the brief.
- Set up only what the test is about (the existing test fills the fuel tank so it tests navigation, not economy).
- Bound every simulation loop by time (`t < 600`), never `while (true)`.
- For UI, assert on `toPlain()` text containing the expected words.
- For generation or balance changes, also sweep seeds, for example:
  `for ($s=1; $s -le 20; $s++) { node -e "..." }` or a short loop added to `selftest` over several seeds.

## Bad practices

- Deleting or loosening an assertion to make a change pass. Fix the code, or record in the brief why the behaviour changed.
- Tests that depend on real time, `Math.random()` or terminal size.
- Tests that read or write the player's real saves (`~/.voidspace`).
- Calling a feature done after only playing it by hand.
