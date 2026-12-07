# Skill: terminal and console programming

## How drawing works

1. `render(state, w, h)` creates a fresh `Screen(w, h)`: two flat arrays, characters (`ch`) and styles (`st`).
2. `draw*` functions call `scr.put(x, y, text, style)`. `put` clips anything off-screen, so callers need no bounds checks.
3. `toAnsi()` turns the buffer into one string: moves the cursor to each row (`ESC[row;1H`) and emits a style code only when the style changes. Written with one `stdout.write` per frame, so there is no flicker.
4. `toPlain()` gives the same frame as text, for the self-test.

## ANSI codes in use (`E = '\x1b['`)

| Code | Meaning |
|---|---|
| `E+'?1049h'` / `'?1049l'` | Enter / leave the alternate screen (restores the user's terminal on exit) |
| `E+'?25l'` / `'?25h'` | Hide / show cursor |
| `E+'2J'` | Clear screen (on start and resize) |
| `E+'0m'` | Reset style |
| `S.*` | Colours: 3x = normal, 9x = bright, `1m` bold, `2m` dim, `7m` inverse |

## Raw input

`readline.emitKeypressEvents(stdin)` + `stdin.setRawMode(true)` gives one `keypress(str, key)` per key with `key.name`, `key.shift`, `key.ctrl`. Ctrl+C must still exit.

## Layout rules

- Minimum 80x24; below that, show the "please enlarge" message only.
- Fixed regions: HUD rows 0–1, content `top=2` to `bottom=h-7`, log and help in the last 6 rows.
- Use `fit(text, n)` for any text that could overflow (truncates with `~`).
- Colours carry meaning (see `_shared/coding-standards.md`); never rely on colour alone. Pair it with text (ON/OFF, OK/NO).

## Bad practices

- Writing to stdout from anywhere but `main()`, or more than once per frame.
- Forgetting cleanup. `process.on('exit', cleanup)` must restore cursor, style, screen and raw mode. Test that quitting leaves a usable terminal.
- Unicode box-drawing or emoji: the width differs across Windows terminals. Stay with ASCII.
- Hard-coding the 80-column layout; use `scr.w`/`scr.h`.
