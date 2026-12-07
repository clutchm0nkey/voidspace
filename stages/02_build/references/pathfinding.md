# Skill: A* pathfinding and routing

## `astar(g, sx, sy, tx, ty, smart)`

- 8-direction grid search. Straight step costs 1, diagonal √2, each multiplied by the cost of the cell entered.
- **Heuristic:** octile distance `max(dx,dy) + (√2-1)*min(dx,dy)`. It never overestimates when every cell costs at least 1, so paths are optimal. Keep every cell cost ≥ 1 or the heuristic stops being safe.
- **Cell costs:** basic nav = 1 everywhere (flies straight through rocks). Smart nav: asteroid 8, nebula 2.5, uncharted 1.2, else 1. Orbit tracks (`T.ORBIT`, VS-003) are open space: cost 1 for both navs, and charted from the start.
- **Stars are walls.** A target inside a star returns `null`.
- **Data structures:** binary min-heap of `[f, index]`, flat typed arrays for g-scores, came-from and closed set. Stale heap entries are skipped by the `closed` check (lazy deletion).
- Returns the path from start (excluded) to target (included), or `null`.

## Around it

- `planRoute(game, start, points)` chains legs between waypoints.
- `routeEstimate` sums fuel and time along a route; shown on the map before engaging.
- `addWaypoint` enforces nav limits: waypoint count, leg range (straight-line distance), and reachability.
- `rerouteIfHazard` (smart nav only): when the next 15 cells contain known asteroids, re-plan and keep the new route only if it has fewer rocks.
- `mapRoutes` caches plan and preview routes by a key string so A* does not run on every frame.

## Rules

- A full search allocates arrays of 7,200 cells. Do not call it every frame; cache by inputs like `mapRoutes` does.
- Any new terrain needs a cost decision for both basic and smart nav.
- Route display and actual flight must use the same function, so the preview never lies.

## Bad practices

- Costs below 1 (makes the heuristic overestimate, so paths go wrong silently).
- Re-planning every cell during flight without a trigger.
- Using `Math.hypot` straight-line distance as the travel cost; it ignores terrain.
