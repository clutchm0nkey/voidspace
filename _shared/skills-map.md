# Skills map

The skills VOIDWRIGHT is built on, where each is documented, and the order to learn them. One home per skill: this file only points.

| # | Skill | Used for | Lives in |
|---|---|---|---|
| 1 | Modern JavaScript and Node.js | Everything | `_shared/coding-standards.md` |
| 2 | Code architecture of this game | Knowing where a change belongs | `_shared/architecture.md` |
| 3 | Game design and balancing | Economy, modules, failure states | `stages/01_design/references/game-design-and-balance.md` |
| 4 | Procedural generation | Galaxy, names, seeds | `stages/01_design/references/procedural-generation.md` |
| 5 | Terminal and console programming | ANSI output, raw input, layout | `stages/02_build/references/terminal-rendering.md` |
| 6 | Game loop, state and input | `update()`, UI modes, `handleKey()` | `stages/02_build/references/game-loop-and-input.md` |
| 7 | A* pathfinding and routing | Nav computers, re-routing | `stages/02_build/references/pathfinding.md` |
| 8 | Headless testing | `--selftest` | `stages/03_test/references/selftest-guide.md` |
| 9 | Git and GitHub feature branching | `task/VS-NNN` → `develop` → `main` | `.claude/skills/vs-git-workflow/SKILL.md` |

## Learning path

1. Skills 1 and 5: enough to change the UI.
2. Skill 6: enough to add gameplay (hazards, missions).
3. Skills 4 and 7: enough to change navigation or the galaxy. Red Blob Games (redblobgames.com) has excellent free articles on A* and procedural maps.
4. Skill 8 throughout: every change keeps the self-test current.
