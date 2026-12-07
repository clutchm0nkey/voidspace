---
name: vs-git-workflow
description: Git and GitHub feature-branching for the VoidSpace project (repo clutchm0nkey/voidspace). Every piece of work gets its own task/VS-NNN branch cut from develop and merged back into develop once the self-test passes. Use it when starting work on VoidSpace ("start a task", "new feature", "let's work on the game"), when committing, when finishing a task ("merge this", "we're done"), when releasing develop to main, or when asked which branch or task number we're on. Do NOT use it for other repositories.
---

# VoidSpace git workflow

Remote: `https://github.com/clutchm0nkey/voidspace` (`origin`).

## Branches

| Branch | Purpose | Who writes to it |
|---|---|---|
| `main` | Released, known-good versions only | Merges from `develop`, on Harvey's say-so |
| `develop` | Working branch; GitHub default branch | Merges from `task/VS-NNN` only |
| `task/VS-NNN` | One task: a feature, fix, balance change or refactor | All day-to-day commits |

Never commit directly to `develop` or `main`. Never force-push `develop` or `main`.

## Task numbers

`VS-NNN`, three digits, zero-padded (`VS-001`, `VS-002`, ...). The next number is one higher than the highest existing task branch, local or remote, merged or not:

```bash
git fetch origin --prune
git branch -a --list '*task/VS-*' | sed -E 's/.*VS-([0-9]+).*/\1/' | sort -n | tail -1
```

No result means the next task is `VS-001`. Never reuse a number, even if a branch was deleted.

### Parts of a big task

An epic planned in parts (agreed for VS-003) uses one branch per part: `task/VS-NNN-P`, e.g. `task/VS-003-1` … `task/VS-003-4`. Each part is cut from `develop`, tested and merged on its own, exactly like a task. Commit messages use the part: `VS-003-1: ...`. The number command above still works (it reads `003` from `task/VS-003-2`), so the next new task after VS-003 is VS-004. Where this skill says `task/VS-NNN`, a part branch `task/VS-NNN-P` follows the same rules.

## 1. Start a task

```bash
git switch develop
git pull --ff-only origin develop
git switch -c task/VS-NNN
git push -u origin task/VS-NNN
```

Then copy the brief template to `stages/01_design/output/brief.md` and put the branch name in it. Confirm a clean working tree (`git status`) before starting; if there are uncommitted changes, stop and ask.

## 2. Work on the task

- Commit small, working steps. Message format: `VS-NNN: <imperative summary>`, e.g. `VS-004: add mining laser module to CATALOG`.
- Stage files by name; never `git add -A` blindly. Check `git status` first.
- Push regularly: `git push`.
- If `develop` moved on while you worked: `git fetch origin && git merge origin/develop` into the task branch, then re-run the self-test.

## 3. Finish a task (merge into develop)

Only when `stages/03_test/output/check.md` starts with `pass` (the self-test passed and every acceptance item has an assertion).

```bash
node game/starship.js --selftest          # must end with SELFTEST OK
git switch develop
git pull --ff-only origin develop
git merge --no-ff task/VS-NNN -m "Merge task/VS-NNN: <summary>"
node game/starship.js --selftest          # again, on the merged result
git push origin develop
git branch -d task/VS-NNN
git push origin --delete task/VS-NNN
```

`--no-ff` keeps each task as one visible merge in history. If Harvey prefers review on GitHub, push the task branch and open a pull request into `develop` instead (`https://github.com/clutchm0nkey/voidspace/compare/develop...task/VS-NNN`); merge it there with a merge commit.

On a merge conflict: stop, show the conflicting files, and resolve with Harvey. Never pick a side blindly.

## 4. Release (develop into main)

Only when Harvey asks.

```bash
git switch main && git pull --ff-only origin main
git merge --no-ff develop -m "Release vX.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin main --tags
git switch develop
```

## Rules for Claude

- Ask before every `git push`, merge into `develop` or `main`, and branch deletion, unless Harvey has said to go ahead for this task.
- Never use `--force`, `reset --hard`, `--no-verify`, or rewrite pushed history.
- Never commit secrets, `node_modules/`, or editor/OS files (see `.gitignore`).
- At the start of a session, report the current branch and whether it is a `task/VS-NNN` branch; if on `develop` or `main` with work to do, start a task first.
