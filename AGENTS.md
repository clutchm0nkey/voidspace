# VoidSpace

VoidSpace develops VOIDWRIGHT, an ASCII starship game for the terminal (Node.js, no dependencies). What leaves this workspace is a playable, self-tested game in `game/`.

## Where things live

| Path | What it holds |
|---|---|
| `Play VoidSpace.cmd` | Double-click to play (Windows). |
| `game/` | The product: `starship.js` (entry), `src/` (modules), `test/selftest.js`. Run `node game/starship.js`. |
| `stages/` | The pipeline every change goes through: 01_design → 02_build → 03_test. |
| `_shared/` | Rules every stage follows: coding standards, architecture, the skills map. |
| `_templates/` | Blank starters. A new change starts as a copy of `feature-brief.md`. |

## Route by what just happened

| Situation | Go to |
|---|---|
| Any new work (first step, every time) | Cut a `task/VS-NNN` branch from `develop`: `.claude/skills/vs-git-workflow/SKILL.md` |
| New feature, fix or balance change | `stages/01_design/CONTEXT.md` |
| Design brief approved | `stages/02_build/CONTEXT.md` |
| Code changed | `stages/03_test/CONTEXT.md` |
| "Where are we?" | Scan `stages/*/output/` and `stages/03_test/output/check.md` |
| Need to learn a topic first | `_shared/skills-map.md` |

## The one rule

Nothing moves to the next stage until the last one's check passes. Code is never "done" until `node game/starship.js --selftest` ends with `SELFTEST OK`, and a task branch is only merged into `develop` after that.
