# 02_build - change the code to match the brief

One job: implement the approved brief in `game/starship.js`.

## Inputs
Working (this run):
- `../01_design/output/brief.md` (must be approved; if missing, stop and say so)
- `../../game/starship.js`

Reference (every run):
- `../../_shared/coding-standards.md`
- `../../_shared/architecture.md`
- Only the references this brief needs:
  - `references/terminal-rendering.md` for anything on screen
  - `references/game-loop-and-input.md` for rules, timing, keys
  - `references/pathfinding.md` for navigation or routing

Do NOT load: `../01_design/references/` (decisions are already in the brief).

## Process
1. Make the change in the section named by the brief (`_shared/architecture.md`).
2. Add or update the self-test assertions for each acceptance item at the same time.
3. Run `node game/starship.js --selftest` from the workspace root.
4. Play it briefly: `node game/starship.js --seed 42`.
5. Write `output/build-notes.md`: what changed, by function name, and anything left out.

## Outputs
- Changed `game/starship.js`
- `build-notes.md` -> `output/`

## Check
Every acceptance item in the brief is implemented and the coding standards' "Avoid" list is not broken.
