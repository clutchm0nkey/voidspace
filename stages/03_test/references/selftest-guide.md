# Skill: headless testing (`--selftest`)

## What it does today

`node game/starship.js --selftest` runs without a terminal:

1. Fixed seed 12345: basic nav refuses an over-long leg.
2. Refit to a Tactical Navigator; the old module goes to cargo.
3. Plot waypoints along an A* path to the nearest other station, engage, simulate `update(game, 0.05)` until arrival; check survival, position and auto-dock.
4. Power: an overloaded loadout is detected; switching modules off fixes it.
5. Seed 777: drive the game only through `handleKey` presses (shop, refit, map, waypoint, engage, quit confirm).
6. Prints the map and bridge as plain text, then `SELFTEST OK`. Any failed `assert` prints `FAIL: ...` and exits with code 1.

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
- Calling a feature done after only playing it by hand.
