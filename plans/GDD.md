# Crawl — Game Design Document

> Version: 0.1 (prototype scope)
> Last updated: 2026-03-20

---

## 1. Concept

**Crawl** is a web-based idle dungeon crawler built with Phaser 3 and TypeScript.
The player sends autonomous adventurer agents into a procedurally generated dungeon.
Adventurers navigate the dungeon, collect loot, fight enemies, and (if they survive) return home.
The player's role is configuration: choosing adventurers, equipping them, and deciding how large and dangerous to make the dungeon.

### Design pillars

- **Watch it happen** — the core satisfaction is watching agents behave intelligently without hand-holding.
- **Deterministic** — every dungeon run is seeded, so behaviour is reproducible and testable.
- **Incremental complexity** — prototype first (traversal + loot), then layer in combat, gear, and meta-progression.

---

## 2. Core Game Loop

```
Configure dungeon (size / difficulty)
        │
        ▼
Send adventurer(s) into dungeon
        │
        ▼
Agents traverse map, collect gold, fight enemies (auto)
        │
        ├── Adventurer dies → run ends, loot lost
        │
        └── Adventurer reaches exit → loot banked
                │
                ▼
        Spend gold on upgrades / next run
```

One dungeon completes at a time. The player can scale size and difficulty, which requires better-equipped adventurers.

---

## 3. World: The Dungeon

### 3.1 Tile Map

The dungeon is a 2-D grid of tiles. Each tile is one of:

| Type | Description |
|------|-------------|
| `wall` | Impassable |
| `floor` | Walkable |
| `entrance` | Where adventurers spawn |
| `exit` | Goal tile; adventurer banks loot when reached |
| `gold` | Collectable floor tile |
| `enemy` | Occupied floor tile (later phase) |

### 3.2 Procedural Generation

Maps are generated from a **seed string** (stored per run). The same seed always produces the same map. Generator algorithm (prototype scope): BSP (Binary Space Partition) room placement with corridor carving.

Parameters exposed to the player (later phase):
- `width` / `height` — tile dimensions
- `roomCount` — target number of rooms
- `difficulty` — enemy density and strength (later phase)

### 3.3 Navigation Layers

After tile generation the map is converted to **two stacked navigation graphs**:

#### NavGraph (tile-level)

- Each walkable tile becomes a node; ID = `y * width + x`.
- Edges connect 4-directionally adjacent walkable tiles, weight = 1.
- Used by A* (`Pathfinder`) for precise tile-by-tile path computation.
- Not traversed directly at runtime — its paths are precomputed into `WaypointGraph` edges.

#### WaypointGraph (room-level)

A higher-level planning graph built on top of `NavGraph` at map load time:

- **Room-center nodes** — one per BSP room, placed at the room's center tile. IDs equal the room's index in `GeneratedMap.rooms`.
- **Doorway nodes** — placed at the last walkable tile inside a room along the path toward a connected room. Shared across corridors that exit through the same tile (deduplicated by tile ID).
- **Topology per BSP corridor:** `roomCenter_A ↔ doorway_A ↔ doorway_B ↔ roomCenter_B`. Falls back to a direct `roomCenter_A ↔ roomCenter_B` edge when the two rooms are adjacent enough that no distinct doorway tiles exist.
- **Each edge stores the full tile-level path** (sequence of NavGraph tile IDs, source → destination inclusive) so agents follow corridors exactly rather than cutting through walls.
- **Edge cost** = tile path length − 1 (used for Dijkstra).
- Agents use Dijkstra over `WaypointGraph` for high-level planning and then consume the stored tile paths for smooth movement.

> **Bug note (fixed):** `MapGenerator.collectConnections` originally ran before `shuffleArray`, storing pre-shuffle room indices. After the fix, rooms are shuffled first so that `roomConnections` indices match the post-shuffle `rooms` array used by `WaypointGraph`.

---

## 4. Adventurers (Agents)

### 4.1 Prototype Stats

For the initial prototype only one stat matters:

| Stat | Description |
|------|-------------|
| `speed` | Tiles traversed per second |

Later phases will add `hp`, `attack`, `defense`, gear slots, and class abilities.

### 4.2 Agent Behaviour (Prototype)

The agent follows a finite state machine (FSM) operating at **two levels of granularity**:

```
IDLE → PATHFINDING → MOVING ↔ PATHFINDING (visit all rooms) → RETURNING → DONE
```

High-level planning (waypoint graph, Dijkstra):

1. **IDLE** — spawns at entrance waypoint, adds it to the visited set, transitions immediately.
2. **PATHFINDING** — BFS over `WaypointGraph` to find the nearest unvisited room-type waypoint (entrance / exit / room; doorways are skipped as targets). Runs Dijkstra to plan the full waypoint path. If all rooms are visited, plans a path to the exit and transitions to RETURNING.
3. **MOVING** — follows waypoint path, loading each waypoint-to-waypoint tile-leg from the stored edge. Marks waypoints visited on arrival. Returns to PATHFINDING when the waypoint path is exhausted.
4. **RETURNING** — same movement mechanism as MOVING; transitions to DONE on reaching the exit.
5. **DONE** — terminal state; adventurer stops moving.

Low-level movement (tile path, per-frame):

- Each `WaypointEdge` stores the full tile-level path (precomputed A* over `NavGraph`).
- `pathProgress` (0–1) is advanced each frame by `speed / 1000 × deltaMs`.
- Visual position is linearly interpolated between the current tile and the next, giving smooth sub-tile movement.

Future phases will insert **LOOTING** and **FIGHTING** states between MOVING ticks.

### 4.3 Determinism

All random decisions (map generation, future combat rolls) use a **seeded PRNG** (Mulberry32 or similar, no external dependency). The seed is stored in run state and can be replayed.

---

## 5. Loot — Prototype (Gold)

- Each gold tile holds a fixed amount of gold (e.g. 10–50, determined by seeded RNG at map gen time).
- Gold is collected when an agent steps onto the tile; the tile converts to `floor`.
- On run completion all collected gold is added to the player's persistent total (LocalStorage).
- On adventurer death, collected gold for that run is lost.

Later phases will replace/supplement gold with item drops.

---

## 6. Persistence

All persistent state lives in **LocalStorage** under the key `crawl_save`. Shape (v1):

```ts
interface SaveData {
  version: number;          // schema version for migration
  gold: number;             // banked total
  runsCompleted: number;
  runsAttempted: number;
}
```

A backend API may be added later; the save interface should be abstracted behind a `SaveService` so the storage layer can be swapped without touching game logic.

---

## 7. Technical Architecture

### 7.1 Stack

| Concern | Choice |
|---------|--------|
| Language | TypeScript (strict) |
| Renderer | Phaser 3 |
| Build | Vite |
| Testing | Vitest |
| Deployment | GitHub Pages (static) |
| Linting | ESLint + Prettier |

### 7.2 Project Structure (current)

```
crawl/
├── plans/              # Design documents
├── src/
│   ├── main.ts         # Vite entry, Phaser game init
│   ├── scenes/
│   │   └── DungeonScene.ts     # Map render, adventurer rect, debug overlays
│   ├── world/
│   │   ├── MapGenerator.ts     # BSP tile map generation (seeded)
│   │   ├── NavGraph.ts         # Tile map → tile-level adjacency graph
│   │   ├── WaypointGraph.ts    # Room-level planning graph (centers + doorways)
│   │   └── TileTypes.ts
│   ├── agents/
│   │   ├── Adventurer.ts       # Two-level FSM (waypoint plan + tile movement)
│   │   └── Pathfinder.ts       # A* over NavGraph
│   ├── services/
│   │   └── SaveService.ts      # LocalStorage abstraction
│   └── utils/
│       └── rng.ts              # Seeded PRNG (Mulberry32)
├── tests/
│   ├── world/
│   ├── agents/
│   └── services/
├── public/
├── index.html
├── vite.config.ts
├── vitest.config.ts
└── tsconfig.json
```

### 7.3 Rendering Notes

- Phaser renders the tile map as colored rectangles drawn via `Graphics.fillRect` (not a Tilemap asset).
- Adventurers are `Phaser.GameObjects.Rectangle` (yellow); sprites are a future phase.
- `NavGraph`, `WaypointGraph`, and the agent FSM are pure TypeScript classes with no Phaser dependency, making them fully unit-testable.

### 7.4 Debug Overlays

Two in-game overlays are available during development (toggled by keyboard):

- **`O` — Waypoint graph:** edges as tile-path polylines (blue); nodes as colored circles (green = entrance, red = exit, orange = room, grey = doorway); node labels; active path segment highlighted in cyan.
- **`L` — Room bounds:** semi-transparent colored rectangle per BSP room with the room letter in the bottom-right corner.

Node label scheme: room-center nodes are `{Letter}0` (A0, B0, …); doorway nodes are `{Letter}{N}` where the letter matches the connected room-center and N increments per room.

---

## 8. Implementation Phases

### Phase 1 — Project Setup

**Goal:** Working Vite + Phaser 3 + TypeScript dev environment with CI-ready test harness.

**Deliverables:**
- `vite.config.ts`, `vitest.config.ts`, `tsconfig.json` configured
- GitHub Actions workflow: lint → test → build → deploy to `gh-pages`
- Phaser boots to a blank scene with a placeholder "Crawl" title
- Seeded PRNG utility (`src/utils/rng.ts`) with unit tests

**TDD targets:**
- `rng.ts` — given seed `42`, first 5 values match expected sequence (regression test)
- `SaveService` — read/write/clear round-trips in a jsdom environment

---

### Phase 2 — Map & Navigation Graph

**Goal:** Procedurally generate a tile map from a seed and expose a navigation graph over it.

**Deliverables:**
- `MapGenerator` — BSP room + corridor generation; outputs a 2-D `TileType[][]` grid
- `NavGraph` — converts tile grid to an adjacency list; exposes `neighbors(node)` and `nodeAt(x, y)`
- `DungeonScene` renders the tile map (walls/floors/entrance/exit) in Phaser

**TDD targets:**
- Map always contains exactly one `entrance` and one `exit`
- All `floor` tiles are reachable from `entrance` (BFS connectivity check)
- `NavGraph.neighbors` returns only walkable, in-bounds tiles
- Same seed always produces identical tile grid (determinism regression)

---

### Phase 3 — Agent & Pathfinding ✓

**Goal:** An adventurer spawns at the entrance, navigates every room via a two-level graph, and exits.

**Deliverables:**

- `Pathfinder` — A* over `NavGraph`; returns `null` if no path exists
- `WaypointGraph` — room-center + doorway nodes; edges store full tile paths; Dijkstra for high-level planning
- `Adventurer` FSM — IDLE → PATHFINDING → MOVING ↔ PATHFINDING → RETURNING → DONE; BFS finds nearest unvisited room; tile-level movement uses stored edge paths with sub-tile interpolation
- Adventurer rendered as a smoothly moving yellow rectangle in `DungeonScene` with camera follow
- Debug overlays: `O` toggles waypoint graph (node labels, active segment highlight), `L` toggles room bounds
- Fixed `MapGenerator` bug: `shuffleArray` now runs before `collectConnections` so room indices are consistent

**TDD targets (all passing):**

- `Pathfinder` finds shortest path; returns `null` for disconnected nodes; consecutive path nodes are neighbors
- `WaypointGraph` node count ≥ room count; doorway nodes exist; all nodes reachable from entrance; edges bidirectional; tile paths non-empty; cost = path length − 1
- `Adventurer` starts IDLE at entrance; FSM transitions correctly; reaches DONE; ends at exit waypoint; visits all waypoints

---

### Phase 4 — Collectables & Game Loop

**Goal:** Gold tiles populate the map, the agent collects them, and the run resolves with loot banked.

**Deliverables:**
- `GoldTile` — spawned at floor tiles by `MapGenerator` using seeded RNG; holds a gold value
- Agent FSM extended: `LOOTING` state collects gold on tile arrival; `PATHFINDING` targets nearest gold before exit
- Run resolution: on reaching exit, collected gold added to `SaveService`
- Basic HUD: gold collected this run + total banked gold
- "Send Adventurer" button to start a run; result screen on completion

**TDD targets:**
- Gold tiles are placed only on `floor` tiles (never wall/entrance/exit)
- `GoldTile` value range respects configured min/max
- Agent collects gold from tile; tile is removed from the graph's collectables set
- `SaveService` total increases by correct amount after run completion
- Replay: same seed produces identical gold placement and collection order

---

## 9. Out of Scope (Future Phases)

These are intentionally deferred until the Phase 1–4 prototype is stable:

- **Combat** — enemy placement, auto-combat FSM, HP/attack/defense stats
- **Adventurer management** — multiple adventurers, class selection, gear slots
- **Item drops** — loot tables, inventory, equipment effects
- **Dungeon scaling** — configurable difficulty, room density, enemy strength
- **Meta-progression** — spend gold on permanent upgrades
- **Backend / sync** — API-backed save data, leaderboards

---

## 10. Open Questions

- [ ] Should multiple adventurers be able to run simultaneously in a single dungeon, or always one at a time?
- [ ] What is the visual style target? (pixel art, abstract shapes, vector?)
- [ ] Should the player be able to cancel/recall an adventurer mid-run?
- [ ] On adventurer death in a future phase: partial loot recovery or full loss?
