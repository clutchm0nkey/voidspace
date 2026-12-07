# 02_build - change the code to match the brief

One job: implement the approved brief in `game/`.

## Inputs
Working (this run):
- `../01_design/output/brief.md` (must be approved; if missing, stop and say so)
- Only the `../../game/src/` modules the brief's "Sections touched" names (see `_shared/architecture.md`), plus `../../game/test/selftest.js`

Reference (every run):
- `../../_shared/coding-standards.md`
- `../../_shared/architecture.md`
- Only the references this brief needs:
  - `references/terminal-rendering.md` for anything on screen
  - `references/game-loop-and-input.md` for rules, timing, keys
  - `references/pathfinding.md` for navigation or routing

Do NOT load: `../01_design/references/` (decisions are already in the brief).

## Process
1. Make the change in the module that owns it (`_shared/architecture.md`). New code goes in the lowest module that can hold it; never `require` a module further down the table.
2. Add or update the self-test assertions in `game/test/selftest.js` for each acceptance item at the same time.
3. Run `node game/starship.js --selftest` from the workspace root.
4. Play it briefly: double-click `Play VoidSpace.cmd`, or `node game/starship.js --seed 42`.
5. Write `output/build-notes.md`: what changed, by file and function name, and anything left out.

## Outputs
- Changed files in `game/`
- `build-notes.md` -> `output/`

## Check
Every acceptance item in the brief is implemented and the coding standards' "Avoid" list is not broken.
