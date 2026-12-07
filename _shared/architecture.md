# Architecture of game/starship.js

One file, sections in this order. Find code by function name, not line number.

| Section | Key names | Responsibility |
|---|---|---|
| utilities | `mulberry32`, `clamp`, `S` (ANSI styles) | Seeded RNG, helpers |
| screen | `Screen` (`put`, `toAnsi`, `toPlain`) | Off-screen character buffer |
| modules | `SLOTS`, `CATALOG`, `shipStats` | Ship equipment and derived stats |
| galaxy | `T`, `TILE`, `genGalaxy`, `nearStar` | World data and generation |
| pathing | `astar`, `planRoute`, `routeEstimate` | Navigation |
| game | `newGame`, `update`, `engage`, `enterCell`, `rerouteIfHazard`, station services | Rules and simulation |
| UI | `render`, `drawHud`, `drawBridge`, `drawMap`, `drawLogAndHelp` | Read-only drawing |
| input | `handleKey` | Key → action, per view and mode |
| main | `main`, `selftest` | Terminal setup, loop, headless test |

## State

- `game` = `{ seed, g (galaxy), ship, log, time, over, flags }`: everything that would be saved.
- `ui` = `{ view, mode, slotSel, listSel, cursor, ... }`: presentation only, never saved.
- Keep the two apart. A feature that needs to survive a save belongs in `game`.

## Invariants (do not break)

- The ship always has a reactor; reactors draw no power and cannot be switched off.
- Modules can only be refitted while the ship is not flying a course.
- Stars are impassable; A* never routes through them.
- `update(game, dt)` is the only place time advances; `dt` is capped at 0.2 s.
- Every frame is a full redraw from state. No partial screen patches.

## If splitting into modules later

`game/rng.js`, `screen.js`, `catalog.js`, `galaxy.js`, `pathing.js`, `sim.js`, `ui.js`, `input.js`, `main.js`, keeping the same boundaries as the table above.
