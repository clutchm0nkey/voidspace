# Brief: Main menu, save slots, controls screen and in-game options menu

Task: VS-001    Branch: task/VS-001    Date: 2026-12-07    Type: feature

## What and why
Today VOIDWRIGHT drops straight into a random galaxy and everything is lost on quit. This adds the shell around the game: a main menu, three save slots, Continue, a controls screen, and a pause/options menu with save-and-quit. Players can keep a captain across sessions, which the explore → survey → upgrade loop needs to be worth playing.

## Player experience

### Main menu (shown on launch)
```
              V O I D W R I G H T
          an ASCII starship prototype

            > Continue   (Slot 2: Tesosith Station)
              New Game
              Load Game
              Controls
              Quit
```
- Up/Down (or W/S) moves, Enter selects, Esc/Q on the main menu = Quit (no confirmation needed: nothing unsaved).
- **Continue** loads the most recently saved slot that is still playable. Greyed out and skipped by the cursor when there is none.
- **New Game** opens the slot picker. Choosing an occupied slot asks `Overwrite Slot N? Y/N`. A new random galaxy starts (or the `--seed N` galaxy if given on the command line) and is saved to that slot straight away.
- **Load Game** opens the slot picker; Enter loads the chosen slot. Empty slots cannot be chosen. **D** on a slot asks `Delete Slot N? Y/N`.
- **Controls** opens the controls screen.

### Slot picker (New Game and Load Game)
```
  SLOT 1   Kazetor Hub         1,240cr  Hull 82  Played 0:42  Saved 07 Dec 14:03
  SLOT 2   -- empty --
  SLOT 3   DESTROYED near Vexli Outpost  Played 1:15  Saved 05 Dec 18:20
```
Esc returns to the main menu.

### Controls screen
A full-screen, grouped list of every key: General, Bridge, Docked, Nav map, Menus. Up/Down scrolls if it does not fit. Esc returns to wherever it was opened from (main menu or options menu). The same key data also feeds the help line at the bottom of the game screen, so the two can never disagree.

### In-game options menu (pause)
Opened with **Esc** on the bridge (when no list is open) or **Q** from anywhere in the game. The simulation pauses while it is open (ship stops mid-flight and resumes on Resume).
```
          +---- OPTIONS -----------------+
          |  > Resume                    |
          |    Save game                 |
          |    Controls                  |
          |    Save & quit to main menu  |
          |    Save & quit to desktop    |
          |    Quit without saving       |
          +------------------------------+
```
- Up/Down moves, Enter selects, Esc = Resume.
- **Save game** saves to the current slot and logs `Game saved to Slot N.`
- **Quit without saving** asks `Lose progress since last save? Y/N`.
- Esc on the map still goes back to the bridge (Esc always means "back one level"; at the top level it opens options). Q no longer quits directly: the old "press Q twice" confirmation is replaced by this menu.

### Ship destroyed
The game-over box now offers **Enter: main menu** (and Q: quit to desktop). The slot is saved as DESTROYED: it shows in Load Game with its stats, can be deleted or overwritten by New Game, but cannot be continued or loaded.

## Design details

### Data
- **Save location:** `%USERPROFILE%\.voidspace\saves\slot1.json` … `slot3.json` (`os.homedir()`), outside the repo. A `--save-dir <path>` flag overrides it; the self-test uses a temporary folder and never touches real saves.
- **Save format (JSON, `version: 1`):**
  - `meta`: slot, savedAt (ISO time), playTime (seconds of game time), status (`active` | `destroyed`), summary (location name, credits, hull) for the slot picker without loading the whole game.
  - `seed`: the galaxy is regenerated from the seed, then the changes are applied:
  - `known`: fog of war, base64 of the `Uint8Array`
  - `surveyed`: list of surveyed planet indexes
  - `shops`: each station's remaining shop stock
  - `ship`: everything on the ship object, with `docked` stored as the station index and `course` as plain arrays
  - `log`: the last 50 messages; `time`.
- **Most recent slot** for Continue = highest `meta.savedAt` among `active` slots. No separate "last slot" file (one home per fact).

### Rules
- Saving writes to `slotN.json.tmp` then renames over `slotN.json`, so a crash mid-save cannot corrupt a slot.
- A file that fails to parse or has an unknown version shows as `-- unreadable --` in the slot picker, cannot be loaded, and can be deleted or overwritten. The game never crashes on a bad save.
- A save-to-disk error (permissions, disk full) is shown in red in the log or menu; the game keeps running.
- Ctrl+C still exits immediately without saving (emergency exit).
- Saving is allowed anywhere, including mid-flight; loading restores the course and resumes it.

### Balance impact
None on gameplay. Saving is free and unlimited (no save-scumming penalty in a prototype).

## Sections touched
From `_shared/architecture.md`:
- **New section "saves"** between game and UI: `saveGame`, `loadGame`, `listSlots`, `deleteSlot`, `serialize` / `deserialize`. Uses Node built-ins `fs`, `os`, `path` only.
- **New "app" state above `game`:** `state = { screen: 'menu' | 'game', menu: {...}, game, ui, slot, saveDir }`. `game` stays the only thing that is saved; menu state is never saved.
- **UI:** new `drawMainMenu`, `drawSlotPicker`, `drawControls`, `drawOptions`; `render` dispatches on `state.screen`.
- **Input:** `handleKey` dispatches menu screens before game input; options menu intercepts while open.
- **New `CONTROLS` table** (key, action, context) used by both the controls screen and `drawLogAndHelp`.
- **main:** starts at the main menu; `update` runs only when `screen === 'game'` and options are closed; `--seed` applies to New Game; new `--save-dir`.
- **selftest:** runs everything against a temp save folder.
- `_shared/architecture.md` gets the new section and app-state description in the build stage.

## Acceptance (each becomes a self-test assertion)
- [ ] Launch shows the main menu; Continue is disabled when no saves exist.
- [ ] New Game → Slot 1 starts a game and creates `slot1.json` immediately.
- [ ] Choosing an occupied slot for New Game asks to overwrite; N keeps the old save untouched.
- [ ] Save, then load: ship position, credits, hull, fuel, modules, cargo, known map, surveyed planets, station shops, active course and game time all match the original.
- [ ] A loaded mid-flight game continues its course and arrives at the same place as the unsaved original.
- [ ] Continue picks the most recently saved active slot; DESTROYED slots are never picked.
- [ ] A destroyed ship's slot is marked DESTROYED and cannot be loaded; Enter on game over returns to the main menu.
- [ ] A corrupt save file shows as unreadable and does not crash the menu.
- [ ] Delete Slot with Y removes the file; N keeps it.
- [ ] Esc on the bridge and Q in any view open the options menu; the simulation does not advance while it is open; Esc resumes.
- [ ] Options → Save & quit to main menu saves and shows the main menu; Save & quit to desktop saves and returns `quit`.
- [ ] Quit without saving asks Y/N and leaves the last save unchanged.
- [ ] Controls opens from both the main menu and the options menu, and Esc returns to the one it came from.
- [ ] Every key handled by `handleKey` appears in `CONTROLS` (no undocumented keys).
- [ ] All screens render at 80x24 without text running off the edge.
- [ ] Self-test writes saves only inside its temp folder.

## Out of scope
- Rebinding keys, sound, or graphics options in the options menu.
- Autosave on a timer or on docking (could be VS-00x later).
- More than 3 slots, naming slots, cloud or cross-machine saves.
- Splitting `starship.js` into modules (still under the ~1,500 line threshold after this change; revisit at build if it is not).

## Open questions for Harvey
1. **"Continue a save I previously … ended":** I've read "ended" as "quit". A destroyed ship can't be continued; its slot shows as DESTROYED. Should it instead allow **Restart in the same galaxy** (same seed, fresh ship)?
2. **Autosave:** should the game also save on docking at a station, so a crash or Ctrl+C loses less? (Listed as out of scope by default.)
3. **Three slots:** OK, or a different number?
