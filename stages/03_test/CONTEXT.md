# 03_test - prove the game still works

One job: confirm the change works and nothing else broke.

## Inputs
Working (this run):
- `../01_design/output/brief.md` (acceptance list)
- `../02_build/output/build-notes.md`
- `../../game/` (the self-test is `game/test/selftest.js`)

Reference (every run):
- `references/selftest-guide.md`

Do NOT load: design or build references.

## Process
1. From the workspace root run `node game/starship.js --selftest`.
2. Confirm each acceptance item in the brief has a matching `ok` line.
3. Run a seed sweep for anything touching generation or balance (see the guide).
4. Write `output/check.md`.
5. On `pass`, merge the task branch into `develop` (`../../.claude/skills/vs-git-workflow/SKILL.md`, step 3).

## Outputs
- `check.md` -> `output/`: first line `pass` or `fail: <why>`, then the self-test's `ok` lines.

## Check
`check.md` starts with `pass`. On `fail`, go back to 02_build.
