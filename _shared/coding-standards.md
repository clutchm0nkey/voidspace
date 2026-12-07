# Coding standards (JavaScript and Node.js)

Applies to every change in `game/`.

## Keep

- **Zero dependencies.** Node built-ins only (`readline`, `process`). Anyone with Node runs it with no install step.
- **`'use strict'`** and `const` by default; `let` only when the value changes. Never `var`.
- **Data-driven content.** A new module is a new entry in `CATALOG` with `stats(level)` and `describe(stats)`. Never add `if (m.id === 'x')` special cases in game logic.
- **Derived stats are computed, not stored.** Always call `shipStats(ship)`; never cache speed, power or fuel capacity on the ship object.
- **Typed arrays for grids** (`Uint8Array` tiles/known, `Float64Array`/`Int32Array` in A*). Index with `idx(x, y)` and guard with `inb(x, y)`.
- **Pure logic, separate drawing.** Game functions change `game`; `draw*` functions only read state and write to a `Screen`. No `process.stdout` outside `main()`.
- **Player feedback through `log()`**, with a style that means something: red = failure, yellow = warning, green = success, cyan = info.
- **Small named functions** for each action (`refuel`, `upgrade`, `install`). Return early with a log message for each invalid case.

## Avoid (bad practices)

- Magic numbers scattered through logic. Put tuning values beside their feature (as `CATALOG` does) and name them.
- `Math.random()` in game logic. Use the seeded generator so galaxies reproduce (see `stages/01_design/references/procedural-generation.md`).
- Mutating state inside a draw function (exception: the route cache in `mapRoutes`, which only stores a cache).
- Logging every frame. Throttle repeating messages with `game.flags` timestamps, as asteroid and re-route messages do.
- Growing the file without structure. Keep the section banners (`// ---- utilities`, `galaxy`, `pathing`, `game`, `UI`, `input`, `main`). If the file passes ~1,500 lines, split into modules along those banners (see `architecture.md`).
- Removing or weakening a self-test assertion to make a change pass.
