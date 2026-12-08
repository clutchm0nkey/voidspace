# Skill: game design and balancing

## The core loop (protect it)

Explore → survey planets → dock and sell survey data → buy, upgrade and refit modules → reach further.
Every feature should feed this loop or add a meaningful choice to it.

## The player never steers

You plot waypoints and the ship flies itself. Module quality decides how well. New features express themselves through planning and loadout, never twitch control.

## Levers that exist today

| Lever | Where | Trade-off |
|---|---|---|
| Engine | `ion_drive` vs `fusion_thruster` | Speed vs fuel per cell |
| Reactor | `fission` vs `cold_fusion` | Power budget vs price |
| Power budget | `shipStats().powerOk` | Run everything vs switch modules off |
| Nav | `nav_basic` vs `nav_tactical` | Waypoints, leg range, hazard avoidance |
| Sensors | `sensor_array` vs `deep_scanner` | Reveal radius, nebula sight |
| Shield | `deflector` | Asteroid damage absorbed |
| Utility | `fuel_scoop` vs `aux_tank` | Fuel from stars vs capacity |
| Economy | `price`, `upgradeCost`, `buyPrice`, survey pay by body (`CLASS_INFO.survey` in `systemgen.js`: barren 40, ice 50, belt 50, most rocky worlds 60–70, gas giant and oceanic 90, habitable 120, artificial and exotic 150, moons 40; first survey in the universe only), fuel 2cr, hull 3cr | Credits pacing |

Shift travel (VS-003 Part 2):
- **Shift Drive:** 1200cr; range 4 / 7 / 11; fuel use x1.0 / x0.8 / x0.6 per unit of distance.
- **Shift Fuel:** 30cr a unit; tank 8.
- **Harvesting:** raw shift gas at 0.1 x scoop level a second; refining costs 5cr a unit; synthesising takes 3 exotic gas + 25cr for 1 shift gas.
- **Other station prices:** sector charts 100cr; drive repair 100cr.
- **Price multipliers:** +5% per danger level, x1.5 at hostile stations, x2 for fuel and repairs at abandoned ones.
- **Start income:** the start system always holds at least 800cr of first surveys. With 400cr starting money and about 320cr from selling the spare modules, the drive is always reachable without leaving.

Anomalies and encounters (VS-003 Part 3):
- **Skills** come from the current loadout (`skills(ship)` in `anomalies.js`); a powered-off or missing module counts 0:

  | Skill | Formula | Starting ship |
  |---|---|---|
  | Piloting | `speed x 4 + (smart nav ? 10 : 0)` | 12 |
  | Sensors | `radius x 3` | 15 |
  | Engineering | `15 + 3 x spare power` (spare = powerOut − powerUse, min 0) | 27 |
  | Combat | `4 x spare power + 40 x absorb` | 16 |

  There are no weapons yet; Combat stands for overcharged plating and point defence (weapons, VS-005, add to it).
- **Checks:** pass when `roll(1..100) + skill >= difficulty + 8 x danger`. The window shows that same number: `clamp(101 + skill − (difficulty + 8 x danger), 0, 100)` %. Rolls are seeded per captain, anomaly, turn and choice, so the same choices always give the same results. The `scanned` flag lowers every later check by 15.
- **Damage unit** = `(4 + 3 x danger) x (1 − absorb)`, rounded to 1 decimal; "dmg 1x" is one unit. Hull 0 during an encounter ends the captain (`captainLost`, anomaly named in the cause).
- **Fights:** the enemy has `hits = 1 + ceil(danger / 2)` and `attack = 5 + 4 x danger`. The four choices: Fight (Combat 50, removes one hit), Evasive manoeuvres (Piloting 40, this turn's hit chance 30% instead of 60% and damage halved), Divert power to shields (Engineering 40, absorb +0.2 capped at 0.9, offered once), Escape (Piloting 55, ends the encounter without loot). The enemy hits on a seeded roll < 0.6 (0.3 after an evade). Winning applies the scene's win result, usually the loot; losing is death.
- **Reward budget:** `60 + 90 x danger` cr per anomaly. Materials count at `floor(value / 2)`, modules at `buyPrice x 0.4`, data and Shift Fuel at 1:1 (30cr), charts at 100cr; the rest is credits (x1.5 for combat in an unlawful system). The 8% Shift Drive rule (alien/derelict/historical, danger 2+, never the start system) is added on top. A danger-1 anomaly is worth about 150cr at 2–3 turns; a danger-4 one about 420cr, and the starting ship has poor odds against it (Combat 16 vs 50 + 32), so it pays to refit first or escape.
- **Material values:** basic 4, special 10, rare 30, `shift_gas` 16, `salvage` 14, `alien_artifacts` 60.
- **Sell limits:** a station buys at most 6 whole units of each material, at `floor(value / 2)` cr regardless of its price multiplier; demand recovers 1 unit per 120 units of universe time. No material is sold anywhere below any station's pay price. Abandoned stations do not buy. At most about 180cr per alien-artifact visit and a trickle for gas, so harvesting cannot be farmed.

Failure states: hull 0 (game over), fuel 0 (adrift, emergency tow 150cr; in a system with no station the beacon brings a long-range tug to the nearest system with one, 300cr), power deficit (engines stall).

## Balance questions for every brief

1. Does the new option make an existing one strictly worse? If yes, give the old one a niche or cut it.
2. What does it cost in credits, power and fuel? Free power is a red flag.
3. How many survey runs does it take to afford? (A typical survey is 40–90cr; a start system holds about 6–15 surveyable bodies.) A Mk1 upgrade should be a few runs, not dozens.
4. Can the player get stuck with no way forward? There must always be a recovery path (as the tow is for fuel).
5. Is it visible? The player must be able to see the number that matters (HUD, slot panel, map side panel).

## Bad practices

- Tuning by feel without writing the numbers in the brief.
- Adding a resource with no sink, or a sink with no source.
- Punishing without warning: always log a warning before a failure state (as the low-fuel warning on engage does).
- Content that only works on one seed. Test balance on several seeds (`--seed N`).
