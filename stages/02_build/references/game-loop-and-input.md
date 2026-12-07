# Skill: game loop, state and input

## The loop (`main` → `tick`)

Every 50 ms: measure real elapsed time, call `tick(state, min(0.2, dt))`, then redraw. `tick` runs `update(game, dt)` only on the game screen and only when nothing is paused (options menu, confirm box, name entry, controls screen), then `processPending`. Each key press also handles input, runs `processPending` and redraws immediately, so controls feel instant.

- **Time-based movement:** `ship.progress += speed * dt`; the ship steps a cell when progress reaches the cell cost (1 straight, √2 diagonal). Nebulae multiply speed by 0.6.
- **dt cap 0.2 s:** stops a stalled terminal from teleporting the ship through hazards.
- **Each cell entered** runs `enterCell`: reveal, asteroid damage (death → `captainLost`), planet survey, waypoint tick-off. Then smart nav may re-route.
- **Two clocks:** `game.time` (this captain) and `game.universe.time` (the universe, across captains). History uses the universe clock.

## State layers

- **App state** (`state`): which screen, menus, overlays, settings, data folder. See `_shared/architecture.md`.
- **`game`**: the living captain's simulation. **`game.universe`**: what outlives the captain.
- **`ui`**: view state (`view: bridge|map`, `mode: slots|swap|shop`, selections, cursor, `options`).
- One-shot messages use `game.flags` (e.g. `scooping`, `pwrWarn`, `rockLog` timestamps) so the log is not spammed. Flags are not saved.
- **The game layer never touches the disk.** It sets `game.pending.deathSave` / `dockSave`; `processPending(state)` decides whether to save (death always; dock only if autosave is on).
- `game.over` stops `update`; input is limited to Enter (new captain), M (main menu) and Q (quit).

## Input (`handleKey`)

Dispatch order: confirm (Y/N) → name entry → controls screen → menu screens → `handleGameKey` (options menu → game over → Q opens options → map → bridge lists → bridge).
Return `'quit'` to ask `main` to exit; otherwise change state directly. Esc always means "back one level"; at the top of the bridge it opens the options menu.

## Adding a feature

1. Data first: `CATALOG` (`src/catalog.js`), `T`/`TILE` (`src/galaxy.js`), fields in `newCaptainGame` (`src/sim.js`), or `universe.world` if it must outlive the captain.
2. Rule in `src/sim.js`, as its own function that logs its outcome.
3. Key in `handleGameKey` (`src/input.js`), in the right view or mode, **and an entry in `CONTROLS`** (`src/controls.js`, with `ids` and, if it belongs in the help line, `help` and `in`). The self-test fails if a key is handled but not listed.
4. Display in the relevant `draw*` function (`src/ui.js` for game views, `src/render.js` for menus and overlays).
5. If it must survive a save: check `serializeUniverse` / `gameFromSave` (`src/saves.js`) carry it, and that the round-trip test covers it.
6. Assertion in `selftestShell` or `selftestNavigation` (`game/test/selftest.js`).

## Bad practices

- Frame-count logic ("every 20 frames"). Use `game.time` and `dt`.
- Reading the clock inside `update`; time only comes in through `dt`, which is what makes the self-test deterministic.
- Disk access from the game section; ask through `game.pending` instead.
- A key that works in one view but silently does something else in another. Check every view and mode.
- Writing a help line by hand instead of adding to `CONTROLS`.
