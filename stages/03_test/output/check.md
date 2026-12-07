pass

VS-003 Part 1 test run 2026-12-07

| Acceptance item | Result |
|---|---|
| Hierarchical world (galaxy -> sector -> system) saved as format v2 | pass: world.galaxy with 1 sector / 1 system; save version 2 with world and captain knowledge |
| Every system has 1-4 stars with type, size, temperature, luminosity, age, stability, role | pass: 600 systems (408 single, 154 binary, 32 trinary, 6 quaternary) |
| Ordered orbit bands; empty bands allowed; no two planets share a band | pass: 600 systems |
| Every planet has a parent star/group, every moon a parent planet | pass: 600 systems, 0 orphans |
| Close pairs: circumbinary AB planets; wide companions: S-type planets named B | pass: 129 close-pair and 87 wide-companion systems with planets, all correctly named |
| Numerals follow orbit order; moon letters; belts not numbered as planets | pass: 600 systems |
| Designations never change (knowledge changes, save/load) | pass |
| Class, temperature and ice follow the zone | pass: no outer volcanic worlds, no innermost gas giants, ice iff below -20 C |
| Belts sit on a band, have deposits, leave a routable gap | pass: 455 belt systems escape the inner system; all 455 sealed when the gaps are filled (proves the gaps do the work) |
| System map: one object per cell, every body on its band's track | pass: 600 systems |
| System listing: orbital tree, parentage, fits 80x24, scrolls | pass |
| Undetected bodies show no details; surveys reveal details for that captain only | pass |
| Starting system guarantees over 300 seeds | pass: 2 stations, >= 4 surveyable bodies, a belt, an exotic-gas giant in all 300 |
| Same seed + generator version give an identical system | pass |
| Version-1 universes removed at start-up (changed by decision 2); unreadable kept; menu reports it | pass |
| All existing VS-001 behaviour still passes | pass: all 81 earlier checks (4 adapted to the orbital world; see build notes) |

Totals: 100 checks, exit 0, `SELFTEST OK`, also via `Play VoidSpace.cmd --selftest` from C:\.

Not yet done: hands-on play by Harvey (no interactive terminal in this session).

```
ok   basic nav rejects a leg beyond its range
ok   swap module moves old one to cargo
ok   waypoint 1 at 52,39
ok   engage lays in a course and undocks
ok   ship survived the trip (hull 100.0)
ok   arrived at Belkanar Station after 2.1s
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
ok   a game loaded mid-flight arrives where the original does (57,30)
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
ok   captain marked dead with cause and place (near Torul Station)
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
ok   600 systems: stars, ordered bands, parentage, numerals, zones and one object per cell
ok   single, binary and trinary systems all occur ({"1":408,"2":154,"3":32,"4":6})
ok   close pairs have circumbinary AB planets (129), wide companions have their own (87)
ok   every belt leaves a gap ships can route through (455 systems; 455 sealed when the gaps are filled)
ok   the starting system guarantees hold over 300 seeds (2 stations, 4 surveyable bodies, a belt, an exotic-gas giant)
ok   the same seed and generator version give an identical system
ok   a new universe holds galaxy -> sector -> system, and the captain flies in the start system
ok   saves are format v2 with the world and the captain's knowledge
ok   undetected bodies start unknown (Testes A II)
ok   the listing shows undetected bodies as "uncharted body" without their name
ok   flying onto Testes A II surveys it, worth 50cr
ok   the listing shows a surveyed body's class details and deposits
ok   Enter on the listing shows the body on the system map
ok   designations do not change when the captain's knowledge changes
ok   designations and knowledge are identical after save and load
ok   a survey reveals details for that captain only
ok   found a system with more rows than the screen
ok   the System listing fits 80x24 and scrolls to its last entry
ok   version-1 universes are removed at start-up (unreadable folders kept) and the main menu says so
ok   self-test did not touch the real save folder
SELFTEST OK
```
