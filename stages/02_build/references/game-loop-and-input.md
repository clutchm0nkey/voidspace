# Skill: game loop, state and input

## The loop (`main`)

Every 50 ms: measure real elapsed time, call `update(game, min(0.2, dt))`, then redraw. Each key press also handles input and redraws immediately, so controls feel instant.

- **Time-based movement:** `ship.progress += speed * dt`; the ship steps a cell when progress reaches the cell cost (1 straight, √2 diagonal). Nebulae multiply speed by 0.6.
- **dt cap 0.2 s:** stops a stalled terminal from teleporting the ship through hazards.
- **Each cell entered** runs `enterCell`: reveal, asteroid damage, planet survey, waypoint tick-off. Then smart nav may re-route.

## State

- `game` holds simulation state; `ui` holds view state (`view: bridge|map`, `mode: slots|swap|shop`, selections, cursor).
- One-shot messages use `game.flags` (e.g. `scooping`, `pwrWarn`, `rockLog` timestamps) so the log is not spammed.
- `game.over` stops `update` and limits input to R (new galaxy) and Q.

## Input (`handleKey`)

Dispatch order: quit confirmation → game over → map view → bridge sub-modes (swap/shop) → bridge. Return `'quit'` or `'restart'` to ask `main` to act; otherwise change state directly.

## Adding a feature

1. Data first (`CATALOG`, `T`/`TILE`, fields in `newGame`).
2. Rule in the game section, as its own function that logs its outcome.
3. Key in `handleKey`, in the right view or mode, and in the help line in `drawLogAndHelp`.
4. Display in the relevant `draw*` function.
5. Assertion in `selftest`.

## Bad practices

- Frame-count logic ("every 20 frames"). Use `game.time` and `dt`.
- Reading the clock inside `update`; time only comes in through `dt`, which is what makes the self-test deterministic.
- A key that works in one view but silently does something else in another. Check every view and mode.
- Forgetting the help line, so a feature exists but nobody can find it.
