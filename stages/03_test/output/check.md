pass

VS-003 Part 2 test run 2026-12-07

| Acceptance item | Result |
|---|---|
| Galaxies at 5 x 5 (default), 10 x 10, 15 x 15 from New Universe; custom sizes in code | pass: size step tested by key presses; 3 x 7 custom passes every rule |
| Sector identity, coordinates, name, classification, profile, owner/state, danger, own system grid with empty positions | pass: 100 galaxies |
| Sectors are not uniform | pass: every galaxy has 3+ classifications and a 3+ spread in system counts |
| Classification shapes resources | pass: rare metals on 15.5% of bodies in Mining sectors vs 9.3% in Standard |
| Factions: 4+, all properties, connected territory, contested only on borders, every system owned or in an ownership state | pass: 100 galaxies |
| Ownership changes without regenerating | pass: changed, saved, loaded, kept |
| Galaxy and Sector maps at 80 x 24 with legends; large galaxies scroll; knowledge levels look different | pass: 5 x 5 and 15 x 15 |
| No jump without a Shift Drive, with the reason shown | pass |
| Every refusal reason reported | pass: offline, damaged, out of range, not enough fuel, docked, flying, unknown destination |
| Jump uses the stated fuel; arrival at the edge; system generated, stored, explored; fly there; jump back | pass |
| Revisited system identical; lazy generation order-independent | pass |
| Shift Fuel: buy; harvest raw shift gas (needs survey) then refine; synthesise from exotic gas | pass |
| Start system over 300 seeds: Shift Fuel, Drive Mk1 at 1200cr, refinery, shift-gas giant | pass (plus 800cr+ of surveys, added in build) |
| Same seed reproduces the galaxy | pass |
| New captain inherits the world, not the knowledge | pass |
| Version-2 universes removed at start-up | pass |
| Play-test fixes (Harvey, 2026-12-07): sectors 50-70% full, fewer systems when dangerous; log 9 lines; help line no longer overwritten | pass: 4 new checks |
| All existing checks still pass | pass: 104 earlier checks (6 adapted for the new flow and format; see build notes) |

Totals: 150 checks, exit 0, `SELFTEST OK`, also via `Play VoidSpace.cmd --selftest` from C:\.

Not yet done: hands-on play by Harvey.

```
ok   basic nav rejects a leg beyond its range
ok   swap module moves old one to cargo
ok   waypoint 1 at 59,26
ok   engage lays in a course and undocks
ok   ship survived the trip (hull 100.0)
ok   arrived at Tesdraos Outpost after 2.7s
ok   auto-docked on arrival
ok   overloaded loadout is detected
ok   powering modules off fixes the deficit
ok   launch shows the main menu
ok   Continue is disabled when there are no saves
ok   New Universe asks for a universe name, a captain name and a galaxy size
ok   an empty name cannot be accepted
ok   names stop at 20 characters
ok   Esc leaves name entry
ok   the galaxy size step starts on Small
ok   Right chooses a bigger galaxy
ok   the chosen galaxy size is used
ok   New Universe saves to saves/kazetor-sector/ immediately
ok   typed names and --seed are used
ok   a duplicate universe name gets its own -2 folder
ok   first survey is credited to the captain
ok   a waypoint near the planet was plotted
ok   ship is mid-flight before saving
ok   mid-flight save succeeds
ok   save then load restores ship, cargo, charts, surveys, station stock, course, log and times
ok   the previous save is kept as universe.prev.json
ok   a game loaded mid-flight arrives where the original does (64,33)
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
ok   captain marked dead with cause and place (near Tesdraos Outpost)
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
ok   galaxy size renders at 80x24
ok   options menu renders at 80x24
ok   controls renders at 80x24
ok   confirm renders at 80x24
ok   game over renders at 80x24
ok   universe list renders at 80x24
ok   every help line fits in 80 columns
ok   600 systems: stars, ordered bands, parentage, numerals, zones and one object per cell
ok   single, binary and trinary systems all occur ({"1":439,"2":130,"3":25,"4":6})
ok   close pairs have circumbinary AB planets (111), wide companions have their own (69)
ok   every belt leaves a gap ships can route through (455 systems; 455 sealed when the gaps are filled)
ok   the starting system guarantees hold over 300 seeds (2 working stations selling Shift Fuel, a Shift Drive Mk1 and a refinery, 4 surveyable bodies, a belt, a shift-gas giant, 800cr+ of surveys)
ok   the same seed and generator version give an identical system
ok   a new universe holds galaxy (5 x 5) -> sectors -> systems, and the captain flies in the start system
ok   saves are format v3 with the world and the captain's knowledge
ok   undetected bodies start unknown (Linysol A II)
ok   the listing shows undetected bodies as "uncharted body" without their name
ok   flying onto Linysol A II surveys it, worth 50cr
ok   the listing shows a surveyed body's class details and deposits
ok   Enter on the listing shows the body on the system map
ok   designations do not change when the captain's knowledge changes
ok   designations and knowledge are identical after save and load
ok   a survey reveals details for that captain only
ok   found a system with more rows than the screen
ok   the System listing fits 80x24 and scrolls to its last entry
ok   version-1 universes are removed at start-up (unreadable folders kept) and the main menu says so
ok   100 galaxies: unique sectors with all properties, valid ownership, connected faction territory, contested only on borders
ok   every 5 x 5 galaxy has at least 4 factions with name, classification, government, strength, interests, attitude and relations
ok   no galaxy is uniform: several classifications and dense and sparse sectors in every one
ok   a 5 x 5 galaxy generates and passes every rule
ok   a 10 x 10 galaxy generates and passes every rule
ok   a 15 x 15 galaxy generates and passes every rule
ok   a 3 x 7 galaxy generates and passes every rule
ok   the same seed reproduces the same galaxy
ok   Mining sectors hold more rare metals than Standard ones (15.5% vs 9.3% of bodies)
ok   a system generated later is identical, whatever was generated before it
ok   a captain starts with the home sector explored, its systems known and the neighbours detected
ok   the Galaxy map marks you, unknown and detected sectors, with a legend
ok   the Sector map shows the systems of your sector
ok   without a Shift Drive the Sector map says why a system cannot be reached
ok   a 15 x 15 Galaxy map fits 80 x 24 and scrolls to its last row
ok   no jump is possible without a Shift Drive
ok   a powered-off drive is reported
ok   a damaged drive is reported
ok   missing Shift Fuel is reported
ok   jumping while docked is refused
ok   jumping while flying a course is refused
ok   an uncharted system is an unknown destination
ok   a distant system is out of range
ok   Narrhacor is reachable for 2 Shift Fuel
ok   Enter on a reachable system asks to confirm the jump
ok   the jump moves the ship to the new system and uses the stated Shift Fuel
ok   the ship arrives outside the outermost orbit; the system is generated, stored and explored
ok   the ship flies normally in the new system
ok   the ship jumps back and the home system is exactly as it was
ok   Shift Fuel can be bought (32cr a unit)
ok   nothing is harvested from a gas giant you have not surveyed
ok   the fuel scoop harvests raw shift gas (1.22), which is not yet fuel
ok   a station refinery turns raw shift gas into Shift Fuel
ok   the refinery synthesises shift gas from 3 exotic gas for 26cr
ok   sector charts bought at a station chart every sector within 2 of it
ok   asteroid hits on a battered hull can damage the Shift Drive
ok   a station repair fixes the hull and then the drive
ok   in a system with no station, the beacon tows you to the nearest system that has one
ok   the universe saves
ok   ownership changes and generated systems survive save and load without regenerating
ok   a new captain inherits the world (generated systems) but not the dead captain's charts
ok   universes from Part 1 (save version 2) are removed at start-up
ok   self-test did not touch the real save folder
SELFTEST OK
```
