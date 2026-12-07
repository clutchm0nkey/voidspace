# Build notes: VS-002

Brief: `stages/01_design/output/brief.md`. Branch: `task/VS-002`. Type: refactor (no behaviour change) + launcher.

## How the split was done

Mechanically, not by hand, so no function body was retyped:
1. A script cut the pre-split `game/starship.js` into its top-level declarations (each with the comments directly above it) and assigned each one to a module from a fixed name → module table.
2. For each module it found which top-level names the code uses (comments and string contents ignored), generated the `require` lines, and exported only the names other modules or the test use.
3. It refused to write anything if a module used a name from a module further down the dependency order.

Edits beyond moving code, all mechanical:
- `require` / `module.exports` lines and a one-line header comment per module.
- `main()`: `return selftest();` became `return require('./test/selftest').selftest();`.
- The section banner comments (`// ---- name`) were dropped; the file is now the boundary.

## Resulting layout (lines)

| File | Lines | Requires |
|---|---|---|
| `game/starship.js` | 64 | util, saves, menus, render, input (+ test on `--selftest`) |
| `src/util.js` | 30 | - |
| `src/screen.js` | 43 | util |
| `src/catalog.js` | 96 | - |
| `src/galaxy.js` | 110 | util, catalog |
| `src/pathing.js` | 88 | util, catalog, galaxy |
| `src/sim.js` | 344 | util, catalog, galaxy, pathing |
| `src/saves.js` | 134 | galaxy, sim |
| `src/controls.js` | 72 | util |
| `src/ui.js` | 269 | util, catalog, galaxy, pathing, sim, controls |
| `src/menus.js` | 99 | util, galaxy, sim, saves, ui |
| `src/render.js` | 139 | util, screen, controls, ui, menus |
| `src/input.js` | 236 | util, catalog, galaxy, sim, saves, controls, ui, menus |
| `test/selftest.js` | 375 | everything |

## Differences from the brief's layout
- `fit` moved from the UI section to `util.js` (menus and render need it too), as the brief listed.
- `drawOptions` and `drawGame` live in `render.js`, not `ui.js`: `drawOptions` needs the `OPTIONS` list from `menus.js`, and `ui.js` sits above `menus.js`, so putting it in `ui.js` would have created a cycle. `drawGameOver` stayed in `ui.js`.

## Launcher
- `Play VoidSpace.cmd` (workspace root): sets the window to 100x32, checks Node.js is installed, runs `game\starship.js` with any arguments, pauses only if the game exits with an error.
- `.gitattributes`: `*.cmd` and `*.bat` are always checked out with Windows (CRLF) line endings.

## Docs updated
`AGENTS.md`, `CONTEXT.md`, `_shared/architecture.md` (file table + dependency order), `_shared/coding-standards.md` (module rules replace the banner rule), `stages/02_build/CONTEXT.md`, `stages/02_build/references/game-loop-and-input.md`, `stages/03_test/CONTEXT.md`, `stages/03_test/references/selftest-guide.md`.

## Bugs noticed (not fixed, out of scope)
None found during the split.
