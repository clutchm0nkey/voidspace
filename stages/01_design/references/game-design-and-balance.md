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

Failure states: hull 0 (game over), fuel 0 (adrift, emergency tow 150cr), power deficit (engines stall).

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
