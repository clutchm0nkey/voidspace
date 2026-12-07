# Brief: Split starship.js into modules

Task: VS-002    Branch: task/VS-002    Date: 2026-12-07    Type: refactor

## What and why
`game/starship.js` is 1,932 lines, past the 1,500-line limit in `_shared/coding-standards.md`. One file that size is hard to navigate, makes every change touch the same file, and lets sections reach into each other without anyone noticing. This task splits it into modules along the section boundaries that already exist, **without changing anything the player can see or do**. It is done now, before VS-003 (wrecks and salvage), so features and refactoring never share a branch.

## Player experience
None inside the game. Same game, same keys, same screens, same saves. `node game/starship.js` (and `--seed`, `--data-dir`, `--selftest`) work exactly as before.

**Added on approval (Harvey, 2026-12-07):** a double-click launcher, `Play VoidSpace.cmd`, in the workspace root, so the game no longer has to be started from a typed terminal command. It opens a console window big enough for the game, explains if Node.js is missing, passes on any arguments, and keeps the window open if the game exits with an error.

## Design details

### Layout
```
game/
  starship.js          entry point only: reads the command line, runs the terminal loop (main)
  src/
    util.js            mulberry32, clamp, SQ2, ANSI styles (E, S), fit
    screen.js          Screen
    catalog.js         SLOTS, CATALOG, mod, prices, shipStats
    galaxy.js          MW, MH, T, TILE, idx, inb, randomName..., genGalaxy, nearStar
    pathing.js         astar, planRoute, routeEstimate
    sim.js             universe, captains, update, flight, station services, captainLost
    saves.js           universe folders, settings, serialize / load / list / delete
    controls.js        CONTROLS, helpLine, controlsLines
    ui.js              game views: newUI, drawHud, drawBridge, drawMap, drawLogAndHelp, drawGameOver, drawOptions
    menus.js           app state and flows: newState, openMainMenu, enterGame, tick, processPending, new universe / captain, playUniverse
    render.js          render() and the menu, entry, controls and confirm screens
    input.js           handleKey and its handlers
  test/
    selftest.js        selftestNavigation + selftestShell (run by --selftest)
```

### Rules
- **Plain CommonJS** (`require` / `module.exports`), Node built-ins only, still zero dependencies and no build step.
- **One direction of dependencies, no cycles:** util → screen → catalog → galaxy → pathing → sim → saves → controls → ui → menus → render → input → starship.js. A module only requires modules to its left.
- **Each module exports only what other modules or the tests use.** Everything else stays private to the file.
- **Code moves, it is not rewritten.** Function bodies keep their logic. The only edits allowed are `require` lines, `module.exports`, and the small moves needed to break a cycle (noted in the build notes).
- **Target size:** no file over ~400 lines. If one is bigger, note why in the build notes rather than splitting mid-section.

### Docs
- `_shared/architecture.md`: the section table becomes a file table with the dependency order.
- `_shared/coding-standards.md`: "keep section banners" becomes "one concern per module, dependencies flow one way".
- Skill references that name `starship.js` sections point at the new files.

### Balance impact
None.

## Sections touched
All of them (moved, not changed).

## Acceptance (each becomes a check)
- [ ] `node game/starship.js --selftest` passes with the same checks as before the split (81), now run from `game/test/selftest.js`.
- [ ] **Identical behaviour:** a scripted session (main menu → new universe → refit → plot and fly a course → options → save → load → death → new captain) renders exactly the same 80x24 frames before and after the split, frame by frame, and writes byte-identical saves.
- [ ] Galaxy generation is identical for 50 seeds (saves stay valid).
- [ ] A save written by the pre-split game loads in the split game.
- [ ] Every module can be loaded on its own (`require`) without errors, and there are no circular requires.
- [ ] No file in `game/` is over ~400 lines, or the build notes explain it.
- [ ] `game/starship.js` contains only the entry point.
- [ ] Docs updated as listed above.
- [ ] Double-clicking `Play VoidSpace.cmd` starts the game from any current folder, and the file is stored with Windows line endings.

## Out of scope
- Any behaviour, balance or text change, including fixes to bugs found along the way (note them for a later task instead).
- Changing the save format.
- Splitting the self-test into many small test files (one test module is enough for now).
