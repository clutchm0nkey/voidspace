# Brief: Main menu, persistent universes, controls screen and in-game options menu

Task: VS-001    Branch: task/VS-001    Date: 2026-12-07    Type: feature
Revision 2: universes outlive captains; saves are folders (unlimited list); autosave-on-dock toggle.

## What and why
Today VOIDWRIGHT drops straight into a random galaxy and everything is lost on quit. This adds the shell around the game (main menu, saves, controls screen, pause/options menu) and changes what a save *is*: a save is a **universe** that keeps existing after a captain dies. A new captain can start in the same universe, and everything that happened before stays part of it: surveyed planets, emptied shops, and a permanent record of every captain, including how and where they died. Later tasks build on that record (wrecks to find, wanted status, history at stations).

## Core concepts

| Concept | What it is | Lifetime |
|---|---|---|
| **Universe** | One galaxy (seed) plus everything that changed in it: surveyed planets, station stock, wrecks, the captains registry and the history log. | Until the player deletes it |
| **Captain** | The current player character: name, ship name, ship, credits, cargo, fuel, their own star charts (fog of war), their message log, play time. | Until death. Then they become a permanent entry in the registry and the universe waits for a new captain. |
| **Registry** | One record per captain who ever lived in the universe: name, ship, dates, status (active / dead), cause and place of death, credits and surveys at the end, plus an open `record` field for future facts such as wanted status, bounties or reputation. | Forever |
| **History** | Dated events: captain arrived, planet first surveyed (by whom), ship destroyed (where, how). | Forever |
| **Wreck** | Data stored where a ship was destroyed: position, ship name, captain, what was on board. | Forever. In VS-001 it is stored only; finding and salvaging it is VS-002. |

Death is final for the captain: a dead captain can never be loaded or continued. The universe can always be continued with a new captain.

## Player experience

### Main menu (shown on launch)
```
              V O I D W R I G H T
          an ASCII starship prototype

            > Continue   (Capt. Mara Voss - Kazetor Sector)
              New Universe
              Load Universe
              Controls
              Quit
```
- Up/Down (or W/S) moves, Enter selects, Esc/Q on the main menu = Quit (nothing unsaved).
- **Continue** loads the most recently saved universe that has a living captain. Greyed out and skipped by the cursor when there is none.
- **New Universe** asks for a universe name and a captain name (each pre-filled with a random name; type to change, Backspace to edit, Enter to accept, Esc to go back). A new galaxy is generated (or the `--seed N` galaxy if given on the command line), saved immediately, and play starts.
- **Load Universe** opens the universe list.
- **Controls** opens the controls screen.

### Universe list (Load Universe)
An unlimited, scrollable list, most recently saved first:
```
  Kazetor Sector      Capt. Mara Voss       1,240cr  Hull 82   Saved 07 Dec 14:03
  Belmon Reach        no living captain     2 captains lost      Saved 05 Dec 18:20
  Drathos Expanse     Capt. Ike Nor         310cr    Hull 100  Saved 01 Dec 09:12
```
- Enter on a universe with a living captain: load and play.
- Enter on a universe with no living captain: asks for a new captain name, then starts that captain at the universe's start station.
- **D** deletes the universe after `Delete Kazetor Sector and all its history? Y/N`.
- Esc returns to the main menu.

### New captain in an existing universe
- Fresh ship and starting money (same as a new game), docked at the universe's start station.
- Their star charts start blank apart from stars and stations, as for any new captain. They do **not** inherit the dead captain's charts.
- The world remembers: planets already surveyed stay surveyed (no survey pay for them again), station stock stays as it was, wrecks stay where they are.
- History gets `Capt. <name> takes command of the <ship>.`

### Controls screen
A full-screen, grouped list of every key: General, Bridge, Docked, Nav map, Menus. Up/Down scrolls if it does not fit. Esc returns to wherever it was opened from (main menu or options menu). The same key data also feeds the help line at the bottom of the game screen, so the two can never disagree.

### In-game options menu (pause)
Opened with **Esc** on the bridge (when no list is open) or **Q** from anywhere in the game. The simulation pauses while it is open (the ship stops mid-flight and carries on after Resume).
```
          +---- OPTIONS -----------------------+
          |  > Resume                          |
          |    Save game                       |
          |    Autosave on dock:  ON           |
          |    Controls                        |
          |    Save & quit to main menu        |
          |    Save & quit to desktop          |
          |    Quit without saving             |
          +------------------------------------+
```
- Up/Down moves, Enter selects, Esc = Resume.
- **Save game** saves and logs `Game saved.`
- **Autosave on dock**: Enter, Left or Right toggles ON/OFF. When ON, the game saves every time the ship docks at a station and logs `Autosaved.` Default ON. The setting is remembered between sessions and applies to all universes.
- **Quit without saving** asks `Lose progress since last save? Y/N`.
- Esc on the map still goes back to the bridge (Esc always means "back one level"; at the top level it opens options). Q no longer quits directly: the old "press Q twice" confirmation is replaced by this menu.

### Ship destroyed
1. The captain is marked dead in the registry with cause (`asteroid impact`), position, nearest known place (`near Vexli Outpost`), universe time, credits and surveys.
2. A wreck record is stored at that position with the ship name, captain, installed modules and cargo.
3. History gets `The <ship> was destroyed near <place>. Capt. <name> was lost.`
4. The universe is saved immediately, even if autosave is off: death cannot be undone by quitting.
5. The game-over box shows the captain's summary and offers **Enter: new captain in this universe**, **M: main menu**, **Q: quit to desktop**.

## Design details

### Storage
- **Data folder:** `%USERPROFILE%\.voidspace\` (`os.homedir()`), outside the repo. `--data-dir <path>` overrides it; the self-test uses a temporary folder and never touches real saves.
- `settings.json`: `{ "version": 1, "autosaveOnDock": true }`.
- `saves\<universe-folder>\` per universe. The folder name is the universe name in kebab-case (`kazetor-sector`), with `-2`, `-3` added if the name is already used. Any folder under `saves\` containing a `universe.json` is listed; there is no index file to keep in sync.
- Inside each universe folder:
  - `universe.json`: the whole save (one file, so it can be written in one step and can never be half-updated).
  - `universe.prev.json`: the previous save, kept as a one-step backup.
  - The folder leaves room for future files (e.g. exported history).

### Save format (`universe.json`, `version: 1`)
- `meta`: universe name, savedAt (ISO), seed, universe time, living captain's summary (name, location, credits, hull) or null, number of captains lost. This is what the universe list reads.
- `world`: `surveyed` (planet index → captain id and universe time), `shops` (each station's remaining stock), `wrecks` (list), `history` (list of `{ time, type, text, captainId }`).
- `registry`: list of captains `{ id, name, shipName, startedAt, endedAt, status, death: { cause, x, y, near } | null, final: { credits, surveys }, record: {} }`. `record` is deliberately open-ended so future features (wanted level, bounties, reputation, kills) are stored on the captain and survive death without a format change.
- `captain`: the living captain or null: `id`, `ship` (everything on the ship object; `docked` stored as a station index, `course` as plain arrays), `known` (their charts, base64 of the `Uint8Array`), `log` (last 50 messages), `time` (their play time).
- The galaxy itself is never saved: it is regenerated from `seed`, then `world` is applied on top.

### Rules
- Saving writes `universe.json.tmp`, moves the current `universe.json` to `universe.prev.json`, then renames the tmp file into place. A crash mid-save leaves either the old or the new save, never a broken one.
- A folder whose `universe.json` fails to parse or has an unknown version shows as `-- unreadable --` in the list; it cannot be loaded but can be deleted. The game never crashes on a bad save.
- A disk error while saving (permissions, disk full) is shown in red in the log or menu; the game keeps running.
- Names: printable ASCII, 1–20 characters, trimmed; random default from the existing syllable generator.
- Ctrl+C still exits immediately without saving (emergency exit). Autosave-on-dock limits what can be lost.
- Saving is allowed anywhere, including mid-flight; loading restores the course and resumes it.
- First-survey credit is universe-wide: a planet surveyed by any captain pays nothing to later captains.

### Balance impact
- Later captains in an old universe earn less from nearby surveys (already taken) and find thinner station stock. That makes them push further out, which suits the exploration loop. VS-002's salvage will be their compensation.
- Saving is free and unlimited (no penalty in a prototype).

## Sections touched
From `_shared/architecture.md`:
- **New section "saves"** between game and UI: `saveUniverse`, `loadUniverse`, `listUniverses`, `deleteUniverse`, `serialize` / `deserialize`, `loadSettings` / `saveSettings`. Node built-ins `fs`, `os`, `path` only.
- **New "universe" layer in game state:** `game.universe = { name, folder, world, registry }`; `game.captainId`. `newGame` splits into `newUniverse(seed, names)` and `newCaptain(universe, name)`. `enterCell` reads and writes `world.surveyed`; ship destruction calls a new `captainLost(game)`.
- **New app state above `game`:** `state = { screen: 'menu' | 'game', menu: {...}, game, ui, settings, dataDir }`. Menu state and `ui` are never saved.
- **UI:** new `drawMainMenu`, `drawUniverseList`, `drawNameEntry`, `drawControls`, `drawOptions`, updated game-over box; `render` dispatches on `state.screen`.
- **Input:** `handleKey` handles menu screens and text entry before game input; the options menu intercepts while open.
- **New `CONTROLS` table** (key, action, context) used by both the controls screen and `drawLogAndHelp`.
- **main:** starts at the main menu; `update` runs only when `screen === 'game'` and options are closed; `--seed` applies to New Universe; new `--data-dir`.
- **selftest:** runs everything against a temp data folder.
- `_shared/architecture.md` is updated with the universe/captain model and the new section during the build stage.
- **Size:** `starship.js` is 1,061 lines and this change will likely take it past the ~1,500-line threshold in `coding-standards.md`. If it does, the split into modules becomes its own refactor task straight after VS-001 and before VS-002, so features and refactoring never share a branch.

## Acceptance (each becomes a self-test assertion)
- [ ] Launch shows the main menu; Continue is disabled when no universe has a living captain.
- [ ] New Universe with typed names creates `saves/<kebab-name>/universe.json` immediately and starts play; a duplicate name gets a `-2` folder.
- [ ] Name entry: typing, Backspace, the 20-character limit and Esc all behave; an empty name cannot be accepted.
- [ ] Save then load: ship position, credits, hull, fuel, modules, cargo, captain's charts, surveyed planets, station stock, active course, log and times all match the original.
- [ ] A game loaded mid-flight continues its course and arrives where the unsaved original does.
- [ ] Every save keeps the previous one as `universe.prev.json`.
- [ ] The universe list shows every universe folder, newest first, and scrolls past one screen of entries (test with 30 universes).
- [ ] Continue picks the most recently saved universe with a living captain and skips universes with none.
- [ ] Destroying the ship: captain marked dead with cause, position and nearest place; wreck stored; history entry added; universe saved even with autosave off.
- [ ] After death: a new captain in the same universe starts at the start station with a fresh ship and blank charts; planets surveyed by the dead captain stay surveyed and pay nothing; the registry lists both captains; anything put in the dead captain's `record` is still there.
- [ ] A dead captain can never be loaded.
- [ ] A corrupt `universe.json` shows as unreadable and does not crash the list; it can be deleted.
- [ ] Delete with Y removes the universe folder; N keeps it.
- [ ] Autosave on dock: when ON, docking saves; when OFF, docking does not; the setting survives a restart via `settings.json`.
- [ ] Esc on the bridge and Q in any view open the options menu; the simulation does not advance while it is open; Esc resumes.
- [ ] Save & quit to main menu saves and shows the main menu; Save & quit to desktop saves and returns `quit`; Quit without saving asks Y/N and leaves the last save unchanged.
- [ ] Controls opens from both the main menu and the options menu, and Esc returns to the one it came from.
- [ ] Every key handled by `handleKey` appears in `CONTROLS` (no undocumented keys).
- [ ] All new screens render at 80x24 without text running off the edge.
- [ ] The self-test writes only inside its temp data folder.

## Out of scope (follow-up tasks)
- **VS-002 Wrecks and salvage:** wrecks become visible on the map when scanned (`x`), flying into one salvages part of what was on board, and history records who found whom. The wreck data saved by VS-001 is designed for this.
- **Records screen:** a view of the registry and history (from the options menu, the universe list and stations).
- **Wanted status, bounties and reputation:** stored in each captain's `record`, so they persist after death without a format change.
- Rebinding keys, sound or display options; naming individual ships separately from captains (the ship name is generated in VS-001).
- Splitting `starship.js` into modules (separate refactor task, see Size above).
