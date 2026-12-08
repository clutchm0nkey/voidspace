# Plan: VS-015 World history, legends, the star calendar and choosing a starting zone

Status: draft 2, with Harvey's notes of 2026-12-08. Not yet a brief. No branch cut (VS-003-3 is not merged).
Task: VS-015, built in parts `task/VS-015-1` to `task/VS-015-4`, before VS-003 Part 4.

## The idea
A new universe has a past. Generation simulates 100 to 500 years (250 normal) of factions, people, ships and inventions, month by month. The player watches it unfold over several minutes. What the history leaves behind is the galaxy they play in:
- the borders;
- who hates whom, and why;
- ruins and battlefields;
- pirate haunts;
- hidden treasure;
- ships and experimental drives or weapons lost somewhere out there.

A Legends viewer lets the player read all of it. Play starts on a star-date calendar that carries on from the last year of history. Before the first captain launches, the player picks a starting zone after seeing what is nearby.

## Coherence: one source of truth
- History is simulated, never written as flavour text. Every event comes from the state of the simulation, and every state change records the event that caused it.
- **Relations carry their reasons.** Each pair of factions keeps its score plus a list of grievances and debts, each tied to an event and a year, for example:
  - `-25 Burning of Kessa Drift (Y212)`
  - `+10 Treaty of Aldar (Y230)`

  The score is the sum of those entries, slowly fading over time. War, peace and alliances are decided from that score.
- **The relations at the end of history are the relations in play.** They are stored in the save and never regenerated:
  - The faction panel on the Galaxy and Sector maps, and the station screen, show a faction's wars, allies and enemies, each with its biggest reason.
  - Whatever reads a faction later (hostile stations today; diplomacy, warfare and the economy in VS-004 to VS-006) reads this one stored state. If the Vorn Syndicate burned Kessa Drift, the Aldar Republic hates them, and the game shows it everywhere.
- History does not keep running during play (that is VS-005). Events from play (surveys, deaths, resolved anomalies) are added to the same history with star dates, so the Legends viewer shows the past and the present together.

## The star calendar
- **Calendar:** 12 months of 25 days, so a year is 300 days.
- **Months:** Alpha, Beta, Gamma, Delta, Epsilon, Zeta, Eta, Theta, Iota, Kappa, Lambda, Mu. These are Greek letter names, as in your examples.
- **Format:** `SD 251 Gamma 14` (year, month, day), shown in the HUD next to the credits.
- **Rate:** 1 day = 120 units of universe time, which is 2 minutes of flying. A year is 10 hours of play.
- **Time that passes off-screen:** Shift jumps and tows already add travel time, so they advance the date. Encounters still freeze time.
- **Start date:** day 1 of the first month after history ends. A history that runs to Y250 starts play on `SD 251 Alpha 1`.
- **New captains:** they join on the universe's last saved date. The universe clock already keeps running across captains, so the date simply carries on (your decision 5).
- Everything dated (history, the captain registry, wrecks, resolved anomalies, first surveys) shows a star date instead of raw time.

## Part 1 (`task/VS-015-1`): Calendar and the political history

### Player experience
- **New Universe:** the flow gains a "History" step: 100 to 500 years in steps of 50, default 250.
- **History screen:**
  - **Layout:** the year and month (`Y137 Zeta`); a galaxy map whose owner letters change as borders move; totals for wars, sectors changed hands, factions fallen and risen, and pirate raids; and a ticker of events as they happen.
  - **Pacing:** one simulated month per display step, about 0.05 s, so 250 years (3000 months) takes about 2.5 minutes and 500 years about 5. These are pacing constants to tune in the brief.
  - **Stopping early:** "End history now" (S) stops at the current year once the 100-year minimum is reached, then asks for confirmation. ESC cancels back to the menu.
  - **No skip-to-end:** you wanted it to take time.
- **Galaxy map:** the side panel gains prosperity, pirate activity, the owner's wars and allies with their reasons, and the last 3 events in that sector.

### Rules (proposed numbers, tuned in the brief)
One seeded stream, `mulberry32(seed ^ 0x4157)`, so the same seed and length always give the same history. The simulation steps monthly, with fixed-order phases:
1. **Economy (monthly):**
   - each held sector earns `prosperity / 5 x (1 + 0.5 per matching interest)`, minus `0.3` upkeep;
   - `wealth` accumulates;
   - `strength` drifts toward `clamp(1 + wealth / 20, 1, 10)`, and `military` follows it.
2. **Prosperity, 0 to 10:**
   - **Start:** 5, or 3 in Frontier and Uncharted sectors, 0 in Dead Zones.
   - **Peace under a stable owner:** +0.2 a year.
   - **Unowned sectors:** drift toward 3.
   - **Raids and battles:** −1 for each raid, −2 for each battle.
3. **Relations:**
   - **Score:** the sum of grievances and debts. Each entry fades by 2% a year and is removed at ±1.
   - **New grievances:** a shared border adds a yearly "border friction" grievance (−1). Raids, captures, broken treaties, assassinations and thefts add named grievances. Trade between sectors adds small debts.
4. **War:**
   - **Declaring:** two bordering factions at ≤ −60 have a 25% chance a year to go to war. The reason is recorded as the biggest grievance (a casus belli).
   - **Fighting:** every war year, each border sector is fought over with `military + d6` on each side, and every battle is named after its sector. A sector that loses two years running changes hands, and in between it shows as `contested`.
   - **Peace:** a treaty comes at a chance of 15% + 5% for each year at war. It is named (for example "Treaty of Aldar"), sets the score to −30 and is recorded as a debt.
5. **Fall and rise:**
   - **Falling:** a faction with no sectors, or with wealth below −50, falls. Its sectors become unowned, half its systems are abandoned, and the sector is marked as a ruin.
   - **Secession:** an overextended faction can lose a poor sector 4 or more sectors from its home, which becomes a new Independent Colonies faction. At most 12 factions exist at once.
6. **Pirates:**
   - **Raids:** syndicates raid 1 to 3 sectors a year within 2 sectors of their territory, choosing rich, weakly held ones.
   - **Seizures:** a syndicate can seize unowned sectors, or sectors whose owner has military ≤ 3.
   - **Pirate activity:** a sector's raids in the last 25 years: NONE, LOW (1 to 2), HIGH (3 to 5) or SEVERE (6+).
7. **Guarantees:**
   - No faction is immune. Every faction has its own capital, and losing it means moving the capital or falling. Expansion and settlers let new nations rise.
   - Zones left empty for 50 years become Unknown Space (a later task adds the unknown race inside).
   - When history ends, every sector held by a lawful nation gets a hub system with today's start guarantees. That is world generation, so choosing a start never changes the world (see the Part 1 brief).
   - Danger is recomputed afterwards, with +1 for HIGH or worse pirate activity.

### Effects in play
- Station prices shift by up to ±10% with prosperity.
- Ownership, danger and pirate territory are as history left them.
- Battlefields and ruins add Derelict or Historical anomalies to some of their systems. They use a new stream (8), so an old galaxy gives exactly today's anomalies; this bumps `ANOMALY_GEN_VERSION` to 2.

### Data and versions
- **Fields:** `galaxy.age`, `galaxy.calendar`; per faction `wealth`, `founded`, `fallen`, `relations[id] = { score, entries: [{ eventId, amount, year }] }`, `wars` and `treaties`; per sector `prosperity`, `raids` and `pirateActivity`.
- **History records:** `world.history` entries become `{ id, date, type, text, refs: { sectors, factions, figures, ships, artifacts } }`. Play-time entries gain a `date`, and old entries are converted on load.
- **Versions:** `genGalaxy` is unchanged (`GALAXY_GEN_VERSION` stays 2). History is applied after it and marked `galaxy.chronicle`. The fields are additive, so `SAVE_VERSION` stays 3. A VS-003 save loads with `age: 0` and its date starting from Y1.
- **Modules:**
  - `calendar.js` (date maths and formatting, right after `util`);
  - `chronicle.js` (the simulation; `stepMonth` for the screen, `simulateHistory` for tests), after `galaxygen`;
  - `worldgenview.js` (the history screen);
  - `menus.js` steps the simulation from `tick`.
  - If a module grows past 400 lines, it is split by concern, for example `chronicle.js` and `factionsim.js`.

### Part 1 acceptance (each becomes a self-test assertion)
- The same seed and length give identical history, and running it in display steps gives the same result as running it all at once.
- Over 300 seeds per size, the rates of wars, changes of hands and raids are logged and stay within the brief's bands. The guarantees always hold.
- Every relation score equals the sum of its entries, and every entry points to a real event. A pair of factions at war has a recorded casus belli.
- The faction panel shows the same wars and enemies as the stored relations.
- The calendar is right: 1 day per 120 time units; month and year rollovers; play starts on day 1 after history ends; a new captain starts on the last saved date.
- Prices follow prosperity, and the battlefield and ruin anomalies appear only in those sectors.
- The history screen fits 80 x 24. S works only after the 100-year minimum, and ESC cancels.
- A VS-003 save loads and plays.

## Part 2 (`task/VS-015-2`): People, ships and inventions

The simulation from Part 1 gains actors. They are generated by the same monthly steps, so their lives line up with the wars and borders around them.

### Who lives in the history
| Kind | Rules |
|---|---|
| **Figures** | Born and dying on the calendar, with a lifespan of about 60 to 120 years. Roles: faction leaders (succession on death or coup), admirals (lead battles in wars), pirate lords (lead syndicates, commit named crimes), scientists (build experimental tech), famous captains. Each has a faction, a ship, deeds (event ids) and a fate: died of age, killed in battle (which one), executed, assassinated, vanished. |
| **Ships** | Named, with a class, owner and captain. Built, they fight in battles, and are destroyed, captured or lost. |
| **Artifacts** | Experimental Shift drives and experimental weapons, built by scientists for their faction. Each test can succeed, fail, be stolen by pirates, or vanish along with its ship. |
| **Treasures** | A pirate lord's loot, which grows with each raid. Before dying or being captured, a lord may hide it in a system of their territory. |

### Legendary events (examples, all from state)
- `Y188 Delta 9: The pirate lord Mara Vorn, "the Red Hand", raided Kessa Drift and burned two stations.` This adds a grievance for the Aldar Republic.
- `Y190 Iota 3: Mara Vorn hid the Vorn Hoard somewhere in the Ashfall Verge.` Then: `Y191 Beta 14: Mara Vorn was executed by the Aldar Republic.`
- `Y203 Theta 20: The ACS Long Patience left Tem on the first test of the Kessler Drive and was never seen again.`
- `Y221 Mu 2: The Helix Lance, an experimental weapon of the Tem Institute, disappeared from Orrin Hold. Its designer, Dr. Ilse Varga, was found dead.`

### What it leaves to find
- **Hidden treasure, lost ships and missing artifacts** become real anomalies: legendary caches, lost vessels and lost prototypes. Each is placed in a specific system when the galaxy is made; the system generates it when it is first generated (stream 8, as above).
- **Clues:** the Legends viewer says only where they were last seen, such as a sector or a lord's territory, never the system. Finding one marks it found in Legends, with your captain's name and the date.
- **Rewards and danger:**
  - **Danger:** 3 to 5.
  - **Reward:** up to 2x the normal budget.
  - **Experimental drives:** give a Shift Drive Mk2 or Mk3.
  - **Experimental weapons:** recovered as a named relic that sells for credits until weapons exist (VS-005); the relic is kept so VS-005 can make it fireable.
  - These are balance questions for the brief.

### Part 2 acceptance
- Every figure, ship and artifact has consistent dates (born before acting, acting before dying) and a fate, and every deed points to a real event.
- Battles have admirals from the factions at war.
- Every hidden treasure, lost ship and lost artifact exists as exactly one anomaly in a system inside the sector its clue names.
- Finding one updates its legend.
- The rules are deterministic over 300 seeds.
- Save size stays under a cap set in the brief: about 1.5 MB for 500 years on a Large galaxy, with routine events summarised.

## Part 3 (`task/VS-015-3`): The Legends viewer

### Player experience
- **Where to open it:** from the main menu for any saved universe (Legends, read-only), and in game with a free key chosen in the brief, which also pauses the game.
- **Tabs:** Events (by date), Figures, Factions, Ships, Artifacts, Sectors.
- **Search:** typing filters each list by name.
- **Entry pages:** each page shows the entry's story as dated lines. Its links (people, factions, sectors, ships) can be selected and followed, and BACKSPACE goes back.
- **Faction pages:** each shows its relations with every other faction and the entries behind each score. These are the same numbers the game uses.
- **The player's captains:** they appear as figures (registry, deeds, death, wreck).
- **Fits the terminal:** the viewer fits 80 x 24 and scrolls.

### Part 3 acceptance
- Every link opens the right entry.
- Each list's count matches the stored data, and search finds by partial name.
- Faction pages match `relations` exactly.
- A dead captain's page shows their death and wreck.
- Every key is in `CONTROLS`.

## Part 4 (`task/VS-015-4`): Choosing the starting zone

### Player experience
- **When it opens:** after history, a "Choose your starting zone" screen shows the galaxy map with a cursor on the recommended zone (`recommendStart` from Part 1: the safest eligible sector after history).
- **Map marks:** pirate-held sectors show a **skull**. Sectors with HIGH or SEVERE pirate activity are marked with a separate symbol. Only sectors held by a lawful nation with a hub can be chosen. Empty zones, Unknown Space (`?`), Dead Zones and pirate-held sectors are shown but can't be chosen. Capitals show `♛`.
- **Side panel for the sector under the cursor:**
  - **Zone:** name, class and danger, with a word for it (Calm, Rough, Dangerous or Lawless).
  - **Faction:** the owner, its wars and allies with their reasons, and what it thinks of the player.
  - **Resources:** the 3 strongest resources.
  - **Stations:** with their services (refinery, Shift Drive for sale).
  - **Planets:** by class, with the total survey value.
  - **Anomalies:** by category, shown only if there are any.
  - **Pirate activity:** NONE to SEVERE, with the syndicates nearby and the last raid. HIGH or worse shows a highlighted warning.
  - **Nearby:** the 8 neighbouring sectors.
  - **Legends here:** the last 3 events, and any rumours of treasure.
- **Keys:**
  - Arrow keys move the cursor.
  - TAB switches panels: Zone, Nearby, History.
  - ENTER chooses the sector, then a Y/N confirm repeats any warning.
  - R returns to the recommended sector.
  - ESC goes back.
- **Truthful preview:** the preview generates the sector's systems with the normal generator into a throwaway copy, so the counts equal what a captain finds. Choosing only sets `galaxy.start` to the chosen sector's hub (Part 1). The hub already exists in the world, so the choice changes nothing else, and previewing stores nothing.

### Part 4 acceptance
- Unselectable sectors can't be chosen. Choosing any selectable sector changes only `galaxy.start`, and its hub passes `startReady` (300 seeds).
- The preview counts equal what a captain finds on arrival, compared field by field.
- Skulls and pirate marks are drawn exactly on the right sectors.
- Previewing stores nothing but the chosen start.
- ENTER, Y on the default cursor gives today's start.
- The screen fits 80 x 24 on all sizes, and every key is in `CONTROLS`.

## Out of scope
- History running during play, and diplomacy or war actions by the player (VS-004 and VS-005).
- Trade routes (VS-006).
- Firing experimental weapons (VS-005).

## Decisions
1. **Task number:** VS-015 (Harvey).
2. **Order:** VS-015 before VS-003 Part 4, so Part 4's seed sweeps run on the final generator (Claude decided, as Harvey delegated).
3. **Pirate-held sectors:** shown with skull icons and not selectable (Harvey). The skull glyph is still open (see the question below).
4. **History length:** 100 minimum, 250 normal, 500 maximum, in steps of 50 (Harvey).
5. **New captains:** they join on the universe's last saved date (Harvey).

6. **Skull glyph and the ASCII rule:** pirate-held sectors use `☠` (U+2620). The ASCII-only rule is dropped for the whole project (Harvey).

## Replacing the ASCII rule (done in Part 1)
- **The new rule:** any Unicode character may be drawn, but each must take exactly one terminal column. That means no emoji presentation forms (no U+FE0F), no wide East Asian characters, and nothing that combines with another character. The screen buffer is one character per cell, so a 2-column glyph would shift the rest of the row.
- **Encoding:** `Play VoidSpace.cmd` switches the console to UTF-8 (`chcp 65001`). `starship.js` already writes strings, so it needs no other change.
- **Docs to update:**
  - `stages/02_build/references/terminal-rendering.md` ("Stay with ASCII");
  - the VS-003 plan, rule 12;
  - the "ASCII starship" tagline is optional to keep.
- **Self-test:** checks the new rule. Every glyph and text a screen draws is a single-column character.
- **Shapes still carry meaning:** colours stay paired with shapes or text, and the `☠` only marks pirate-held sectors.
