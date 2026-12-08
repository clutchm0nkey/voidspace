# Brief: VS-015 Part 1 Star calendar and the political history

Task: VS-015-1    Branch: task/VS-015-1    Date: 2026-12-08    Type: feature (part 1 of 4)    Status: draft, waiting for Harvey's approval
Epic plan: `stages/01_design/output/VS-015-plan.md` (parts 2-4: people, ships and artifacts; the Legends viewer; choosing the starting zone).
Builder: DEVPEON (local agent), reviewed by Claude before merge. Read "Notes for the builder" at the end before writing code.

## Harvey's decisions (2026-12-08)
1. **History takes minutes and must be coherent.** A 250-year history takes several minutes to generate. What it leaves (borders, wars, grudges) is the state the game uses from then on, so any faction the player meets behaves according to its real past.
2. **Star calendar:** 12 months of 25 days, months named after Greek letters (Alpha to Mu). One day passes for every 2 minutes in game.
3. **History length:** 100 years minimum, 250 normal, 500 maximum.
4. **New captains** in an existing universe start on the universe's last saved date.
5. **The ASCII-only rule is dropped for the whole project.** Single-column Unicode glyphs are allowed (the pirate skull `☠` arrives in Part 4).
6. **Order:** VS-015 is built before VS-003 Part 4 (Claude's call, delegated by Harvey).
7. **Many capitals, no immune faction.** Every faction has its own capital. Any nation can rise and fall, and when history ends the map shows the capitals that survived.
8. **Choosing the starting zone never changes the world.** The world is complete when history ends. Choosing only picks where the captain is placed. Empty (unowned) zones cannot be chosen.
9. **Empty zones become Unknown Space.** A zone left empty long enough is lost to the unknown. Later this becomes gameplay: an unknown race to find, then fight or ally with (a later task).

## What and why
Today a universe is born in its final state: factions, borders and danger are rolled once and never change. This part gives the universe a past. It also gives the game a calendar.

Generation runs months of history, by default 3000 (250 years):
- factions earn from their territory;
- sectors grow rich or poor;
- grudges build up for reasons that are recorded;
- wars are declared and fought sector by sector, and end in named treaties;
- factions fall and leave ruins, and new colonies break away;
- pirate syndicates raid and seize the weak;
- factions expand into empty zones and settlers found new nations;
- capitals can fall, and a nation that loses its capital moves it or collapses;
- zones left empty too long become Unknown Space.

The galaxy the player starts in is what history left. Every relation between factions carries the dated events behind it, so the game can always say why two factions hate each other.

This part covers politics and economy only. Parts 2 and 3 add people, ships, artifacts and the Legends viewer on top of the same simulation.

## Player experience

### New Universe
- A fourth step follows "Galaxy size": **History**, a choice from `100 years` to `500 years` in steps of 50. The default is `250 years`.
- Pressing ENTER on it opens the **History screen** instead of starting the game.

### The History screen (80 x 24)
```
 THE MAKING OF THE KESSARIN SPIRAL                       Year 137 Zeta  (137/250)
 [##########################..........................................] 55%
   A B C D E                      Wars 6 (2 now)   Sectors changed hands 19
 1 a a . b b                      Nations 7 (2 fallen, 3 risen)    Raids 212
 2 a a c b b
 3 . c c c d                      Y137 Zeta 12  Battle of Kessa Drift: the
 4 p p c d d                        Aldar Republic holds against the Tem Combine.
 5 p p . d d                      Y137 Zeta 3   The Vorn Syndicate raided
                                    Ashfall Verge and Orrin Reach.
                                  Y136 Mu 20    The Tem Combine declares war
                                    on the Aldar Republic (the Burning of
                                    Kessa Drift, Y131).
 S: end history now (from year 100)   ESC: cancel
```
- **Map:** owner letters as on the Galaxy map, with `.` for an empty zone and `?` for Unknown Space. A capital shows a `♛` after its letter and a contested sector a `~`, so nothing relies on colour. Medium and Large galaxies draw a compact map that fits. (The mock above is simplified.)
- **Ticker:** the newest events at the top.
- **Pace:** one simulated month per display step, `HISTORY_MONTHS_PER_TICK = 1` on the 50 ms loop. 250 years therefore takes about 2.5 minutes, 100 years about 1 minute and 500 years about 5 minutes.
- **S (end history now):** works only after the year-100 minimum. It asks `End history at the end of year N? (Y/N)`, then finishes the current year and stops.
- **ESC:** asks `Abandon this universe? (Y/N)` and returns to the main menu. Nothing is saved.
- **While a Y/N question is open,** the simulation pauses.
- **When history ends,** the screen lists the surviving nations and their capitals (`♛ Aldar Republic - Kessa Drift (C3)`), then `History complete: N years. Press ENTER to begin.` The captain starts at the recommended zone's hub (Part 4 puts the player's choice here) on `SD <N+1> Alpha 1`.

### In game
- **The date** shows at the right end of HUD row 1 (the view-tab row), e.g. `SD 251 Gamma 14`.
- **Galaxy map:** capitals show `♛` and Unknown Space shows `?`. For an Unknown Space sector the panel says only `Unknown Space. Contact lost Y<year>.`
- **Galaxy map side panel (key 5):** gains `Capital of <nation>` on a capital, plus three lines for the sector under the cursor: `Prosperity 7/10`, `Pirates HIGH (4 raids, last Y248)`, and its last event (date and text, wrapped).
- **Owner faction:** the panel also shows
  - its current wars: `At war: Tem Combine since Y241 (Burning of Kessa Drift)`;
  - its worst enemy and best friend, each with the largest reason behind the score: `Enemy: Vorn Syndicate -85 (Raids on Orrin Reach)`.
- **Panel too small:** the lines are cut with `fit` in this order: last event, then friend, then enemy. Wars are never cut.

## Design details

### The calendar (`src/calendar.js`, new, right after `util`)
- **Constants:**
  - `DAY = 120` units of universe time;
  - `MONTH_DAYS = 25`, `YEAR_DAYS = 300`, `YEAR = 36000`;
  - `MONTHS = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda', 'Mu']`.
- **Epoch:** universe time `0` is day 1 of Alpha in year `galaxy.age + 1`. Time before it is negative, so history events store negative `time`. One clock covers both history and play.
- **Functions:**
  - `dateOf(galaxy, time)` returns `{ year, month, day }` (month 0-11, day 1-25);
  - `formatDate(d)` returns `SD 251 Gamma 14`;
  - `shortDate(d)` returns `Y251 Gamma 14`, used in tickers and panels;
  - `timeOf(galaxy, year, month, day)` is the inverse of `dateOf`.
- **Clock:** play already advances `universe.time` in `update` and in jumps and tows, so nothing new is needed there.
- **Saves:** a universe saved before this part has `age` undefined, read as 0, so its play starts at `SD 1 Alpha 1` and its dates count from there.
- **New captains:** start at the saved `universe.time`, which already happens.

### The history (`src/chronicle.js`, new, after `galaxygen`)
- **Pure and seeded.** `newChronicle(galaxy)` adds the history fields and returns a state object `{ rnd, month, years, events, ... }`. Its RNG is `mulberry32((galaxy.seed ^ 0x4157) >>> 0)`.
- **Steps:**
  - `stepMonth(galaxy, chron)` advances one month;
  - `finishHistory(galaxy, chron)` recomputes danger and classification, then checks the guarantees;
  - `simulateHistory(galaxy, years)` runs everything at once, for `genWorld` and the tests.
- **Determinism:** stepping month by month and running everything at once give identical galaxies and events.
- **Runs on the skeleton.** It runs on the galaxy skeleton only, before any star system is generated. It changes sector and system `owner`, `state` and `contestedBy`, sector `classification`, `secondary` and `danger`, and the faction fields below. It never adds, removes or moves systems.
- **`genGalaxy` is not changed.** Its output for a seed is identical to today's. History is applied afterwards, so `GALAXY_GEN_VERSION` stays 2 and the history adds `galaxy.chronicle = 'chronicle-v1'`.

**New data:**
- **Galaxy:**
  - `age` (years simulated; `0` or missing means no history);
  - `chronicle`;
  - `pairs: { 'f1|f2': { score, entries: [entry] } }` (the key uses the lower id first);
  - `wars: [{ id, a, b, start, end, cause, battles: [eventId], treaty }]`;
  - `start` is `null` until history ends, then points at the recommended hub.
- **Ledger entry:** `{ kind, eventId, amount, time, fades }`.
  - Kinds: `origin`, `outlaws`, `border`, `trade`, `raid`, `seizure`, `battle`, `capture`, `capital`, `war`, `treaty`, `secession`.
  - Only `origin`, `outlaws`, `border` and `trade` have `eventId: null`.
- **Faction:**
  - `wealth` (start 0);
  - `founded` (time; the start of history for the original factions);
  - `fallen` (null, or a time);
  - `capital` (a sector id; starts as `home`, which stays as the founding home);
  - `startSectors` (the number held at the start of history);
  - `milBias = military - strength` (fixed at the start of history).
- **`faction.relations[id]`** stays a number, always equal to `pairs[key].score`, so existing code keeps working.
- **Sector:**
  - `prosperity` (0-10, 1 decimal);
  - `raids: [time]`;
  - `pirateActivity` (raids in the last 25 years at the end of history);
  - `battles` (count);
  - `ruin` (null, or the time of the fall);
  - `baseClass` (the classification before a pirate seizure or Unknown Space);
  - `emptySince` (the time the sector last became unowned, or null);
  - `hub` (a system id, set by `finishHistory`: see "Hubs and the starting zone");
  - `lossStreak` (internal, removed by `finishHistory`).
- **Events** go into `universe.world.history` as `{ id: 'E<n>', time, type, text, captainId: null, refs: { sectors: [], factions: [] } }`. They are kept in time order. Play-time entries keep their current shape and gain `refs` where it is cheap.

**Starting values** (set by `newChronicle`):
- **Prosperity:** 5, or 3 in Frontier and Uncharted sectors, or 0 in a Dead Zone.
- **One `origin` entry for each pair of factions,** with today's rolled relation as its amount (`fades: true`).
- **Pairs where either faction is unlawful** also get an `outlaws` entry of −40 (`fades: false`). Each pair's `origin` is then reduced by 40, so the starting score equals today's value.

**Monthly (every step):**
1. **Economy:**
   - **Income:** each faction earns, for every sector it holds, `prosperity / 5 x (1 + 0.5 x matched interests) / 12`, where an interest matches when the sector's profile has that resource at `>= 1.3`.
   - **Upkeep:** each held sector costs `0.3 / 12`.
   - **Strength and military:** `strength` moves `0.1 / 12` toward `clamp(1 + wealth / 20, 1, 10)`. `military = clamp(round(strength + milBias), 1, 10)`.
2. **Scheduled events:** apply any of this year's events (see "Yearly") that fall in this month.

**Yearly (at Alpha 1, before the monthly phase):**
1. **Fading:** each `fades` entry is multiplied by 0.98, and entries under 1 in size are removed. Then each pair's `score` is recomputed as the rounded sum of its entries, and `faction.relations` is synced to it.
2. **Border and trade entries:**
   - **Border friction:** a pair sharing at least one border (sectors next to each other on the 4-neighbour grid) adds −1 to its single `border` entry (`fades: false`, capped at −30).
   - **Trade:** two lawful bordering factions at peace, both of average prosperity `>= 5`, add +1 to their `trade` entry (`fades: false`, capped at +30).
3. **Prosperity:** +0.2 for a sector held, not contested and its owner not at war; an unowned sector moves 0.2 toward 3; a Dead Zone stays 0; the range is 0-10.
4. **War declarations:**
   - **Who:** any bordering pair of live factions, not at war, with `score <= -60`, has a 25% chance to declare war.
   - **Casus belli:** the cause is the pair's most negative entry that has an event. If there is none, the cause is `border tensions`.
   - **Records:** this creates a `war` event and a −10 `war` entry.
   - **Pirates:** they never declare war; they raid (step 7).
5. **War campaigns:** each ongoing war schedules up to 3 battles this year, each in a seeded random month. Each battle is on a front sector, meaning a sector of one side bordering the other. Capitals can be fronts.
6. **Peace:** each ongoing war ends this year with a chance of `15% + 5% x full years at war`.
   - **Treaty:** a `treaty` event named `Treaty of <randomName>`, scheduled in a random month.
   - **Score:** a `treaty` entry is added with amount `(-30 - score)`, so the score becomes −30 after it.
   - **Contested sectors:** sectors contested between the two return to `controlled` by their holder.
7. **Pirate raids:** each live pirate syndicate schedules 1-3 raids this year.
   - **Targets:** sectors not its own within 2 sectors (Chebyshev distance) of its territory. Each sector's weight is `prosperity x (11 - owner military) / 10`, where an unowned sector counts military 0.
   - **One line per year:** the year's raids by one syndicate are summarised as a single `raid` event in the month of its last raid.
8. **Pirate seizure:** with a 10% chance a year, a syndicate seizes one bordering sector that is unowned or whose owner has `military <= 3` (never Unknown Space).
9. **Fall:** a live faction with no sectors, or with `wealth < -50`, falls. No faction is immune.
10. **Secession:** at most one sector breaks away per year across the galaxy, with a 3% chance for each faction that qualifies.
    - **Who qualifies:** a lawful faction holding more than `1.5 x startSectors`, with a sector of prosperity < 3 at least 4 sectors from its capital (Chebyshev distance).
    - **The cap:** at most 12 live factions and 24 ever.
11. **Expansion:** each live lawful faction with `wealth >= 20` has a 30% chance a year to claim one bordering empty zone. Empty means unowned, not a Dead Zone and not Unknown Space. The claim costs 10 wealth, creates an `expand` event, and the zone's `unclaimed` and `neutral` systems become `controlled` by the faction. `abandoned` systems stay abandoned.
12. **Settlers rise:** at most once a year, each empty zone with prosperity >= 3 has a 2% chance that settlers found a nation there.
    - **The new nation:** a random lawful faction type, with that zone as its home and capital, `strength 3`, `military 3`, `wealth 0` and `origin` 0 with everyone.
    - **Records:** a `rise` event; it counts toward the faction cap.
13. **Unknown Space:** an empty zone whose `emptySince` is 50 or more years ago becomes Unknown Space for good.
    - **The sector:** `baseClass` keeps its class, `classification = 'Unknown Space'`, `state = 'unknown'`.
    - **Its systems:** owner null, `state = 'unknown'`.
    - **Records:** an `unknown` event, `Contact is lost with <sector>. Ships sent there do not return.`
    - **Afterwards:** no faction expands into it, settles it, raids it or seizes it.
    - **Timing:** sectors that start history unowned count from year 1, and a fall or loss sets `emptySince` to that time. A Dead Zone never becomes Unknown Space.

**Battles** are applied in their scheduled month:
- **The roll:** the defender rolls `military + d6` (`1 + floor(rnd x 6)`) and the attacker does the same. A win goes to the higher total, and a tie goes to the defender.
- **When the defender loses:** the sector becomes `contested` (`contestedBy` = the attacker), and the defender's `lossStreak` there goes up by one.
- **Captured:** a sector lost twice in a row changes hands. It becomes `controlled` by the attacker, all systems of the old owner pass to the new one, and `lossStreak` resets. If it was the loser's capital, see "Losing a capital".
- **When the defender wins:** `lossStreak` resets.
- **Cost:** each battle costs the sector −2 prosperity, adds 1 to `battles` and creates a `battle` event, `Battle of <sector name>: <winner> <holds against | drives out> <loser>`.
- **Grudges:** −5 `battle` to the pair, or −15 `capture` when a sector is captured, which also creates its own `capture` event.

**Losing a capital** (by capture or seizure):
- **Moving it:** the faction moves its capital to its most prosperous remaining sector (ties go to the lowest id). It loses 20 wealth and creates a `capital` event, `<sector> falls. The <faction> moves its capital to <new sector>.`
- **Grudge:** −25 `capital` against the captor.
- **No sector left:** the faction falls.

**Raid:** −1 prosperity, and `raids.push(time)`. It adds −3 `raid` to the pair (syndicate, owner) when the sector has an owner.

**Seizure:**
- **The sector:**
  - `baseClass` keeps the old classification;
  - the sector becomes Pirate Territory (the old class becomes `secondary` if it isn't Standard), owned by the syndicate.
- **Its systems:** follow today's rule (30% unclaimed, the rest owned by the syndicate and `hostile`).
- **Grudge:** −20 `seizure` against the old owner, if there was one.
- **The old owner's capital:** if the sector was its capital, see "Losing a capital".
- **Retaken by a lawful faction:** `classification` returns to `baseClass`, and systems that were `hostile` become `controlled` by the new owner.

**Fall:**
- **The sectors:** each becomes unowned (`state: 'unclaimed'`) with `ruin = time` and `emptySince = time`. They can be claimed, settled, or lost to Unknown Space.
- **Their systems:** each of the faction's systems becomes `abandoned` (owner null) on a 50% seeded roll, and `unclaimed` otherwise.
- **The faction:** `fallen = time`, and a `fall` event is recorded.
- **Its wars:** end without a treaty.

**Secession:**
- **New faction:** an Independent Colonies faction is founded, with the seceding sector as its home and capital. It has a fresh id, a unique letter and `randomName`, `strength 3`, `military 3`, `wealth 0` and today's attitude range for its type.
- **Territory:** it takes the sector plus up to 2 bordering sectors of the parent that also have prosperity < 3.
- **Relations:** a `secession` entry of −30 with its parent (with the event). With every other faction it gets an `origin` entry of 0.
- **Records:** a `rise` event.

**finishHistory:**
1. **Pirate activity:** `pirateActivity` = the number of `raids` in the last 25 years.
2. **Danger:** recomputed as `class danger + (contested ? 1 : 0) + (unlawful owner ? 1 : 0) + (pirateActivity >= 3 ? 1 : 0)`, clamped 0-5.
3. **Cleanup:** `lossStreak` is removed and `galaxy.age` is set.
4. **Hubs:** each sector gets its hub (see "Hubs and the starting zone"), and `galaxy.start` is set.
5. **Guarantees** (checked, never assumed):
   - every live faction holds its capital and at least one sector, and every fallen faction holds none;
   - every Unknown Space sector has no owner and all its systems are `unknown`;
   - no sector or system names a fallen or unknown faction as its owner;
   - `relations` equals the pair scores.

   If any of these fails, it is a bug: throw, and let the self-test sweep find it. Do not patch the result.

**Pirate activity levels** (shown on the map): `NONE` (0), `LOW` (1-2), `HIGH` (3-5), `SEVERE` (6+).

### Hubs and the starting zone
- **History knows no start.** The chronicle never reads `galaxy.start`: every sector can be fought over, raided, seized, ruined or lost. `genGalaxy` still picks a start and reserves its C3 position as today, because it must stay unchanged. When history runs, `newChronicle` sets `galaxy.start = null`, and the leftover Standard class of that sector is just part of the map.
- **Hubs are part of the world, not of the choice.** At the end of history (`finishHistory`), every sector held by a live lawful faction gets one **hub**: the developed system where ships are fitted and captains hired.
  - **Which system:** in the capital sector, the system with the lowest id among those `controlled` by the owner; elsewhere, a seeded pick from the chronicle RNG among those systems. A sector with no such system has no hub.
  - **Generation:** a hub generates like today's start system, whoever visits it first: `genSystem` with `start: true` retried until `startReady`, `outfitStations` with `isStart`, and `genAnomalies` with `isStart` (the teaching anomaly).
  - **Where this happens:** `ensureSystem` does it because the skeleton has `hub: true`. `genSystem` and `SYSTEM_GEN_VERSION` are unchanged.
  - **Old saves:** a VS-003 galaxy has no hubs, and its start works as today.
- **Eligible starting zones** (`startEligible(galaxy, sector)`, in `chronicle.js`, reused by Part 4). A sector is eligible when:
  - a live lawful faction holds it;
  - it has a hub.

  So empty zones, Unknown Space, Dead Zones and pirate-held sectors can never be chosen.
- **The recommended zone** (`recommendStart(galaxy)`) is the eligible sector whose owner is not at war, then with the lowest `danger`, then the lowest `pirateActivity`, then nearest the centre, then the lowest id. `galaxy.start` = `{ sectorId, systemId: its hub, stationId }`, where the station id is set when the hub is generated.
- **Choosing changes nothing in the world.** It only sets `galaxy.start` to the chosen hub. In this part the choice is always the recommended zone; Part 4 lets the player choose any eligible zone.
- **If no sector is eligible** (every lawful nation fell): history runs on one year at a time, up to 50 more years, until one is. If none appears even then, the screen says `No nation survived. Press ENTER to generate a new universe.` and starts again with a new seed. The sweep expects this never to happen and fails if it does on any seed.

### Effects in play
- **Unknown Space in play:** a captain can jump in. Its systems generate as normal, but their stations are lifeless (outfitted as `abandoned`: no shop, no market). The unknown race and what is out there come in a later task.
- **Hubs:** see "Hubs and the starting zone".
- **Prices:** `outfitStations` multiplies `priceMult` by `(1.1 - 0.02 x prosperity)`, rounded to 2 decimals. A sector without `prosperity` (a VS-003 save) counts as 5, which gives x1.00, so old universes are unchanged.
- **Battlefield and ruin anomalies:** `genAnomalies` gains a second RNG stream, `systemSeed(galaxySeed, id, 8)`:
  - **Battlefields:** a system in a sector with `battles > 0` gets one extra Derelict anomaly on a 40% roll, named `Warship wreck (Battle of <sector name>)`.
  - **Ruins:** a system in a `ruin` sector gets one extra Historical anomaly on a 40% roll, named `Ruins of the <fallen faction name>`.
  - **Rules:** both use the normal placement, reward and detection rules, with danger at the sector's danger + 1 (max 5). They never appear in a hub system.
  - **Version:** `ANOMALY_GEN_VERSION` becomes 2.
  - **Old saves:** a sector without these fields gets exactly today's anomalies, so backfill on VS-003 saves is unchanged.

### World and flow
- **`genWorld(seed, size, years = 0)`:** with `years = 0`, exactly as today. With `years > 0`: `genGalaxy`, then `simulateHistory` (which ends with `finishHistory` setting hubs and `galaxy.start`), then `ensureSystem` on the start hub.
- **The History screen** needs the stepped form instead: `newChronicle`, `stepMonth` from `tick`, `finishHistory`, then `ensureSystem` on the start hub.
- **`newUniverse(seed, name, size, years = 0)`** and **`newGame(..., years = 0)`** pass `years` on, and `newUniverse(...)` can also take a ready-made galaxy.
- **`years = 0` is for tests only.** The UI minimum is 100. With 0, every existing test sees today's galaxy.
- **`menus.js`:**
  - `startNewUniverse` gains the History step and opens `state.worldgen = { seed, uName, cName, size, years, galaxy, chron, done, stopAt }`, with `state.screen = 'worldgen'`;
  - `tick` advances it by `HISTORY_MONTHS_PER_TICK` months while it is not paused, meaning no `confirm` is open;
  - when it is done and ENTER is pressed, it calls `ensureSystem` on `galaxy.start.systemId`, `newUniverse` with the galaxy, `newCaptainGame` and `enterGame`, and saves.
- **Drawing:** a new `src/worldgenview.js` (after `starmaps`) draws the History screen. `render.js` picks it, and `input.js` handles S, ESC and ENTER on it.

### Unicode instead of ASCII
- **Rule (replaces "Stay with ASCII" in `stages/02_build/references/terminal-rendering.md`):** any Unicode character may be drawn if it takes exactly one terminal column. That means no emoji presentation (U+FE0F), no East Asian wide or fullwidth characters, no combining marks and no control characters.
- **Doc updates:**
  - add this rule and the reason (the screen buffer holds one character per cell);
  - update rule 12 of `VS-003-plan.md` to point to the new rule.
- **`Play VoidSpace.cmd`:** runs `chcp 65001 >nul` before starting node.
- **Test helper:** `test/` gains `isSingleWidth(ch)`, a range check that rejects the classes above. The screen tests check that every character of every drawn frame passes it. In this part every frame is still ASCII, so the check is the guard for later parts.

### Balance impact
1. **Strictly worse?** No new options. History only reshapes the existing map.
2. **Costs:** none for the player. Prices vary by ±10% with prosperity, and danger rises by +1 in raided sectors. Both are visible on the Galaxy map.
3. **Affordability:** start income is unchanged, because every hub has the start guarantees. Every hub sells a Shift Drive Mk1 and has a refinery, so drives become easier to find in lawful space; travel still needs the drive bought and Shift Fuel. The start sector is no longer forced to danger 1 or less. The recommended zone is the safest eligible one, and Part 4 shows danger and pirates before the player chooses.
4. **Can the player get stuck?** No. The start-system guarantees (`startReady`) are untouched, and the tow and Shift Drive paths are unchanged.
5. **Visible:** prosperity, pirate activity, wars and the reasons behind them are shown on the Galaxy map. The date is on the HUD.

## Sections touched
- **New modules:**
  - `calendar.js` (after `util`);
  - `chronicle.js` (after `galaxygen`);
  - `worldgenview.js` (after `starmaps`).
- **Changed modules:**
  - `galaxygen` exports `FACTION_TYPES` and `INTERESTS`, and `SECTOR_CLASSES` gains `Unknown Space` (`weight: 0`, `danger: 3`, no profile). The generator's output is unchanged because weight 0 is never picked;
  - `anomalygen` (stream 8, version 2);
  - `world` (`genWorld` years, hub generation in `ensureSystem`, lifeless stations in Unknown Space, prices);
  - `sim` (`newUniverse` and `newGame` years or galaxy);
  - `menus` (History step, `worldgen` state, tick);
  - `render`, `input` and `controls` (History screen keys);
  - `ui` (HUD date);
  - `starmaps` (Galaxy panel lines);
  - `saves` (nothing new is required, because the fields are additive; read `age` as 0 if missing);
  - `Play VoidSpace.cmd`.
- **Game state:** `galaxy.age`, `chronicle`, `pairs` and `wars`; faction and sector fields as above; history events with negative time and `refs`.
- **Docs:**
  - `_shared/architecture.md` (modules, state, invariants: history runs before any system is generated; `relations` equals the pair score);
  - `procedural-generation.md` (the chronicle);
  - `game-design-and-balance.md` (calendar, prosperity prices, pirate danger);
  - `terminal-rendering.md` and `VS-003-plan.md` rule 12 (Unicode);
  - `selftest-guide.md`.

## Acceptance (each becomes a self-test assertion)
- [ ] **Calendar:** `dateOf` and `timeOf` round-trip. Day 25 Mu of year N plus 1 day is day 1 Alpha of year N+1. 120 units = 1 day. Time 0 is `SD <age+1> Alpha 1`, negative times fall inside the history years, and `formatDate` gives `SD 251 Gamma 14`.
- [ ] **HUD date:** after 240 units of `update`, the HUD shows the date 2 days on. A new captain recruited into a saved universe starts on that universe's saved date.
- [ ] **Determinism:** the same seed, size and years give identical galaxies and events, and stepping month by month gives exactly what `simulateHistory` gives.
- [ ] **`genGalaxy` unchanged:** its output for a seed is identical to before this part, so `years = 0` worlds equal today's. All 307 existing checks still pass.
- [ ] **Ledger consistency:** after history, for every pair, the score equals the rounded sum of its entries and both factions' `relations` equal the score. Every entry of a kind other than origin, outlaws, border and trade points to an existing event. Every war has a cause, and every ended war has a treaty or a fall.
- [ ] **Coherence of ownership:** no sector or system is owned by a fallen or unknown faction. Every live faction holds its capital, and every fallen faction holds nothing. Every captured sector has a matching `capture` event naming the new owner. Every pirate-held sector is Pirate Territory, and a retaken sector has its `baseClass` back.
- [ ] **Hubs and the start:**
  - history results are identical whether or not `genGalaxy`'s start is present (simulate a copy with it deleted and compare);
  - every sector held by a live lawful faction with a `controlled` owner system has exactly one hub, and no other sector has one;
  - each hub generates with `startReady` true, a Shift Drive seller, a refinery and a teaching anomaly (checked on 50 hubs over the sweep);
  - `recommendStart` follows the order rule (checked against a brute-force sort), and `startEligible` is false for empty, Unknown Space, Dead Zone and pirate-held sectors;
  - choosing a zone changes no world data: the galaxy before and after setting `galaxy.start` to any eligible hub differs only in `galaxy.start`;
  - the game begins docked at the recommended hub's start station.
- [ ] **Capitals:** every live faction holds its capital. A forced capture of a capital moves it to the most prosperous remaining sector with a `capital` event, −20 wealth and a −25 entry. A faction losing its last sector falls. Over the sweep, at least one capital move or fall happens on at least 50% of Medium and Large seeds. The History screen's end list matches the live factions and their capitals.
- [ ] **Expansion, settlers and Unknown Space:**
  - forced cases: a wealthy faction claims a bordering empty zone; settlers found a lawful nation in an empty zone; a zone empty for 50 years becomes Unknown Space, with every system `unknown` and an `unknown` event;
  - over the sweep, no Unknown Space sector is ever owned, raided, claimed or settled afterwards, and no empty zone has been empty for 50 or more years when history ends;
  - in play, a station in Unknown Space has no shop and no market.
- [ ] **Sweep** (100 seeds each on Small, Medium and Large at 250 years, plus 20 on Large at 500):
  - the guarantees hold on every seed;
  - prosperity stays within 0-10;
  - `pirateActivity` equals the raids in the last 25 years;
  - danger follows the formula;
  - at least 1 raid on every seed;
  - at least 1 war on at least 80% of Medium and Large seeds;
  - at least 1 captured sector on at least 60% of Medium and Large seeds.

  The builder records the measured rates in `build-notes.md`. If a band is missed, it stops and reports before tuning.
- [ ] **Fall and secession:** a forced test galaxy (a faction set to wealth −60) falls, including the first government faction (no faction is immune). Its sectors are marked ruins with half their systems abandoned (by the seeded roll), and its wars end. A forced overextended faction secedes a qualifying sector into a new Independent Colonies faction, with a −30 `secession` entry.
- [ ] **Battles:** with forced rolls, a defender losing twice in a row loses the sector. One loss gives `contested`, and a win in between resets the streak.
- [ ] **Prices:** a station's `priceMult` follows `(1.1 - 0.02 x prosperity)`. A VS-003 galaxy with no prosperity gets exactly today's prices.
- [ ] **Anomalies:** battlefield and ruin anomalies appear only in battle or ruin sectors and never in a hub system. Generation is deterministic, and a galaxy with no history gets exactly today's anomalies (compared against `ANOMALY_GEN_VERSION` 1 output for the same seeds).
- [ ] **History screen:**
  - by keys, the New Universe flow has a History step defaulting to 250;
  - ticks advance one month each;
  - S before year 100 does nothing; after it, S then Y finishes the current year and stops;
  - ESC then Y returns to the menu with nothing saved;
  - ENTER after completion starts the game on `SD <age+1> Alpha 1` and saves;
  - every frame fits 80 x 24 on all 3 sizes;
  - every key is in `CONTROLS`.
- [ ] **Galaxy panel:** it shows prosperity, the pirate level, and the owner's wars, worst enemy and best friend. The reasons shown are that pair's largest entries.
- [ ] **Saves:**
  - a universe with history saves and loads with identical history, pairs and wars;
  - a VS-003 save (no `age`) loads and plays, with the date counting from `SD 1 Alpha 1`;
  - the save size for 500 years on a Large galaxy is measured and recorded in `build-notes.md`, and must stay under 1.5 MB.
- [ ] **Single-column glyphs:** every character of every frame drawn in the tests passes `isSingleWidth`. `Play VoidSpace.cmd` sets code page 65001 and `--selftest` through it still ends in `SELFTEST OK`.
- [ ] **Timing:** the whole self-test stays under 60 s. If the sweep pushes it over, the builder lowers the seed counts and records it.

## Out of scope
- **Later parts:** figures, ships, artifacts and legendary anomalies (Part 2); the Legends viewer (Part 3); choosing the starting zone and the skull glyph (Part 4).
- **What is in Unknown Space:** the unknown race, contact, fighting or allying with them (a later task, proposed as VS-016).
- **History during play:** history does not continue in play (VS-005 warfare). Factions do not act toward the player differently yet (VS-004 diplomacy).
- **New system content:** no new modules, resources or station services.

## Notes for the builder (DEVPEON)
Read these first:
- `AGENTS.md`
- `_shared/architecture.md`
- `_shared/coding-standards.md`
- `stages/02_build/CONTEXT.md`
- `stages/03_test/CONTEXT.md`

Then read every file you will change before changing it.

- **Branch:** work only on `task/VS-015-1`. Commit there after each step below, with messages starting `VS-015-1: `. **Do not merge, push, rebase or delete branches.** Claude reviews each step, and Harvey approves the merge.
- **Code style:** Node, CommonJS, zero dependencies, `'use strict'`. Source files use **CRLF line endings**: keep them CRLF when you edit. Match the existing style: 2-space indent, single quotes, short functions with a one-line comment saying why.
- **Module order** (a file may only `require` modules **earlier** in this list):
  util, **calendar**, screen, catalog, resources, galaxy, systemgen, galaxygen, **chronicle**, anomalygen, world, pathing, sim, stations, travel, encounters, anomalies, saves, controls, systemview, encounterview, starmaps, **worldgenview**, ui, menus, render, input.
- **Exports:** export only what another module or a test uses.
- **File size:** keep every file under about 400 lines. `chronicle.js` will be big: split it by concern if it passes 400 (e.g. `chronicle.js` for the state, the year and the events; `warfare.js` for battles, falls and secession; `pirates.js` for raids and seizure, all right after `galaxygen`). `sim.js` is at 380 lines, so add as little there as possible. New tests go in new files (`test/calendartest.js`, `test/historytest.js`, `test/historytest2.js`), called from `selftest.js`, which is at 399 lines: add only the calls.
- **Randomness:** all history randomness comes from the chronicle RNG, used in one fixed order. Never use `Math.random` in game code. Tests force outcomes by building a small galaxy by hand or picking seeds. Do not add test-only branches to game code.
- **Text:** single-column characters only (see "Unicode instead of ASCII"). This part draws only ASCII.
- **Write files in chunks.** Write code with the file tools in pieces of about 120 lines; never draft a whole file in your reply.
- **Check after every step:** run `node game/starship.js --selftest`. Set `VS_TRACE=1` to see stack traces.
- **If anything in this brief is unclear or does not fit the code, stop and say so** instead of guessing.
- **Steps** (one commit each):
  1. `calendar.js`, the HUD date, the Unicode rule (doc updates and `chcp`), `isSingleWidth`, with calendar tests;
  2. `chronicle.js` core: `newChronicle`, ledger and pairs, economy, prosperity, fading and border or trade entries, `stepMonth` and `simulateHistory`, events, with determinism and ledger tests;
  3. wars, battles, captures, capitals, peace, fall and secession, with the forced tests;
  4. pirates (raids, seizure, retaking), expansion, settlers, Unknown Space, `finishHistory` (pirate activity, danger, guarantees), plus the sweep;
  5. world and sim integration: hubs (`finishHistory`, `ensureSystem`), `startEligible`, `recommendStart`, Unknown Space stations, `genWorld` years, `newUniverse` and `newGame`, prosperity prices, battlefield and ruin anomalies (`ANOMALY_GEN_VERSION` 2), save round-trip and VS-003 save compatibility, save size;
  6. the History screen: menus History step and `worldgen` state, `worldgenview`, render, input and controls, with key-press tests;
  7. Galaxy map panel lines, with tests;
  8. docs (`architecture`, `procedural-generation`, `game-design-and-balance`, `selftest-guide`), `build-notes.md` and `check.md`.
