# 01_design - decide what to change

One job: turn an idea into an approved brief.

## Inputs
Working (this run):
- The idea, from Harvey
- `../../_templates/feature-brief.md`

Reference (every run):
- `references/game-design-and-balance.md`
- `references/procedural-generation.md` (only if the galaxy or names change)
- `../../_shared/architecture.md`

Do NOT load: `../02_build/references/`, `../03_test/references/`. No code changes in this stage.

## Process
0. Be on a fresh `task/VS-NNN` branch cut from `develop` (`../../.claude/skills/vs-git-workflow/SKILL.md`, step 1). If not, stop and start one.
1. Copy the template to `output/brief.md` and fill in the task number and branch.
2. Fill it in. Check the balance questions in `references/game-design-and-balance.md`.
3. Write every acceptance item so a self-test assertion can prove it.
4. Ask Harvey to approve.

## Outputs
- `brief.md` -> `output/`

## Check
Harvey approves the brief.
