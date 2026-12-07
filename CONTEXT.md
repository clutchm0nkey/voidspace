# VoidSpace pipeline

```
01_design  ->  02_build  ->  03_test  ->  (shipped in game/)
brief.md       code change    check.md: pass
```

| Stage | One job | Output | Check |
|---|---|---|---|
| `stages/01_design` | Decide what to change and why | `output/brief.md` | Harvey approves the brief |
| `stages/02_build` | Change the code in `game/` to match the brief | Code in `game/`, `output/build-notes.md` | Brief's acceptance list ticked; standards followed |
| `stages/03_test` | Prove the game still works | `output/check.md` | `--selftest` passes and new behaviour has an assertion |

Rules for all stages: `_shared/coding-standards.md`, `_shared/architecture.md`.
Skills by topic: `_shared/skills-map.md`.
