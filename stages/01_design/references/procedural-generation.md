# Skill: procedural generation

## How the galaxy is made (`genGalaxy(seed)`)

- **Seeded RNG:** `mulberry32(seed)` returns a function giving 0..1. Helpers `ri(a, b)` (integer range) and `pick(arr)`.
- **Grid:** 120 x 60 (`MW`, `MH`), tiles in a `Uint8Array`, fog of war in `known`.
- **Blobs by random walk:** `blob(type, count, size)` drops a seed point and walks it randomly, painting tiles. 6 nebulae of 260 steps, 14 asteroid fields of 60.
- **Spaced placement with retries:** up to 26 stars at least 10 apart (`farFrom`), each with 0–3 planets at distance 3–5; up to 10 stations away from stars and each other. Each loop has an attempt cap (3000 / 4000) so it always terminates.
- **Names from syllables:** 2–3 entries of `SYL`, capitalised; planets get Roman numerals.
- **Start:** the station nearest the centre.

## Rules

- **Same seed, same galaxy.** Use only the seeded `rnd`/`ri`/`pick` inside generation. `Math.random()` is allowed only to choose a new seed in `main()`.
- **Order matters.** Adding a new random call early changes every later result for every seed. Add new generation steps at the end of `genGalaxy`, or accept that existing seeds change and say so in the brief.
- **Always cap retry loops.** Never `while (!placed)`.
- **Guarantee playability.** After generation there must be a start station and reachable stations. If a feature can block routes (e.g. more asteroids), check it on several seeds.
- **Placement order sets priority.** Later placement overwrites earlier tiles; important features go last or check `free()`.

## Bad practices

- Generation that depends on frame timing or the player's actions.
- Unbounded loops looking for "a valid spot".
- Hand-placing content in one seed and assuming it exists elsewhere.
