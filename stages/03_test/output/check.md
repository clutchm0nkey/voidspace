pass

VS-002 test run 2026-12-07 13:55

| Acceptance item | Result |
|---|---|
| Self-test passes with the same checks as before (now game/test/selftest.js) | exit 0, 81 checks, identical list and results to the pre-split game |
| Identical behaviour: scripted session, frame by frame | 255 of 255 frames identical (text and colours); key results identical; settings.json, universe.json and universe.prev.json byte-identical |
| Galaxy generation identical | 50 seeds compared with the pre-split game: 0 differences |
| Pre-split save loads in the split game | a save written by the pre-split game loads, and re-saving it gives an identical file |
| Every module loads on its own; no circular requires | all 12 modules and the test load alone; no require points down the order |
| No file over ~400 lines | largest: test/selftest.js 375, src/sim.js 344 |
| starship.js is only the entry point | 64 lines: command line, terminal setup, loop |
| Docs updated | see stages/02_build/output/build-notes.md |
| Launcher works from any folder; CRLF | run from C:\ with --selftest: SELFTEST OK; .gitattributes forces CRLF for *.cmd |

```
ok   basic nav rejects a leg beyond its range
ok   swap module moves old one to cargo
ok   waypoint 1 at 41,11
ok   engage lays in a course and undocks
ok   ship survived the trip (hull 94.0)
ok   arrived at Tesosith Station after 6.7s
ok   auto-docked on arrival
ok   overloaded loadout is detected
ok   powering modules off fixes the deficit
ok   launch shows the main menu
ok   Continue is disabled when there are no saves
ok   New Universe asks for a universe and a captain name
ok   an empty name cannot be accepted
ok   names stop at 20 characters
ok   Esc leaves name entry
ok   New Universe saves to saves/kazetor-sector/ immediately
ok   typed names and --seed are used
ok   a duplicate universe name gets its own -2 folder
ok   first survey is credited to the captain
ok   a waypoint near the planet was plotted
ok   ship is mid-flight before saving
ok   mid-flight save succeeds
ok   save then load restores ship, cargo, charts, surveys, station stock, course, log and times
ok   the previous save is kept as universe.prev.json
ok   a game loaded mid-flight arrives where the original does (107,34)
ok   Q opens the options menu
ok   the game is paused while the options menu is open
ok   Esc resumes
ok   the game runs again after resuming
ok   Esc on the bridge opens the options menu
ok   Q opens the options menu from the nav map
ok   Esc on the map still goes back to the bridge
ok   Controls opens from the options menu
ok   Esc on Controls returns to the options menu
ok   autosave ON: docking saves the game
ok   autosave toggled OFF and stored in settings.json
ok   autosave OFF: docking does not save
ok   the autosave setting survives a restart
ok   Save game saves
ok   Quit without saving asks first
ok   N cancels quitting
ok   Y quits and the last save is unchanged
ok   Save & quit to desktop saves and quits
ok   Save & quit to main menu shows the main menu
ok   Continue is offered once a living captain is saved
ok   Controls opens from the main menu
ok   the controls screen scrolls to its last group
ok   scrolling back up responds at once
ok   Esc on Controls returns to the main menu
ok   captain marked dead with cause and place (near Oskaqui Station)
ok   a wreck is stored where the ship died
ok   the loss is written into history
ok   death is saved immediately, even with autosave off
ok   a dead captain can never be loaded
ok   Enter on game over asks for a new captain
ok   the new captain starts fresh at the start station
ok   the new captain does not inherit the dead captain's charts
ok   a planet surveyed by the dead captain stays surveyed and pays nothing
ok   the registry keeps both captains, and the dead captain's record survives
ok   the wreck is still part of the universe
ok   Continue skips the newer universe that has no living captain
ok   Continue loads the most recent living captain
ok   Load Universe lists newest first
ok   loading a universe with no living captain asks for a new one
ok   a corrupt save shows as unreadable
ok   opening a corrupt save shows an error, no crash
ok   N keeps the universe
ok   Y deletes the corrupt universe
ok   Y deletes a universe folder
ok   all 30 universes are listed, newest first
ok   the list scrolls to its last entry
ok   every key the game reacts to is listed in CONTROLS
ok   main menu renders at 80x24
ok   name entry renders at 80x24
ok   options menu renders at 80x24
ok   controls renders at 80x24
ok   confirm renders at 80x24
ok   game over renders at 80x24
ok   universe list renders at 80x24
ok   every help line fits in 80 columns
ok   self-test did not touch the real save folder
SELFTEST OK
```
