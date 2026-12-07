# Skill: headless testing (`--selftest`)

## What it does today

`node game/starship.js --selftest` runs `game/test/selftest.js` without a terminal, in four parts. The test file `require`s the modules in `game/src/` directly, so it can reach anything a module exports:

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
