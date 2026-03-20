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

### 3.3 Navigation Graph

After tile generation the map is converted to a **navigation graph**:

- Each walkable tile becomes a node.
- Edges connect horizontally and vertically adjacent walkable tiles (4-directional; diagonal can be added later).
- Edge weight = 1 (uniform cost, can be extended for terrain difficulty later).

This graph is what agents actually path over; Phaser renders the underlying tile map visually.

---

## 4. Adventurers (Agents)

### 4.1 Prototype Stats

For the initial prototype only one stat matters:

| Stat | Description |
|------|-------------|
| `speed` | Tiles traversed per second |

Later phases will add `hp`, `attack`, `defense`, gear slots, and class abilities.

### 4.2 Agent Behaviour (Prototype)

The agent follows a simple finite state machine (FSM):

```
IDLE → PATHFINDING → MOVING → [LOOTING | FIGHTING] → PATHFINDING → ...
```

1. **IDLE** — spawns at entrance, transitions immediately.
2. **PATHFINDING** — runs A* to the nearest uncollected gold tile or (if none remain) to the exit.
3. **MOVING** — steps along the computed path one tile at a time.
4. **LOOTING** — picks up gold on current tile; transitions back to PATHFINDING.
5. **RETURNING** — A* path to exit; upon arrival, run ends with loot banked.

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

### 7.2 Project Structure (target)

```
crawl/
├── plans/              # Design documents
├── src/
│   ├── main.ts         # Vite entry, Phaser game init
│   ├── scenes/
│   │   ├── BootScene.ts
│   │   ├── DungeonScene.ts
│   │   └── UIScene.ts
│   ├── world/
│   │   ├── MapGenerator.ts     # Tile map generation (seeded)
│   │   ├── NavGraph.ts         # Tile map → navigation graph
│   │   └── TileTypes.ts
│   ├── agents/
│   │   ├── Adventurer.ts       # Agent FSM
│   │   └── Pathfinder.ts       # A* over NavGraph
│   ├── loot/
│   │   └── GoldTile.ts
│   ├── services/
│   │   └── SaveService.ts      # LocalStorage abstraction
│   └── utils/
│       └── rng.ts              # Seeded PRNG
├── tests/
│   ├── world/
│   ├── agents/
│   ├── loot/
│   └── services/
├── public/
├── index.html
├── vite.config.ts
├── vitest.config.ts
└── tsconfig.json
```

### 7.3 Rendering Notes

- Phaser renders the tile map using a `Phaser.Tilemaps.Tilemap` built from the generated tile data (not loaded from a file).
- Adventurers are Phaser `GameObjects` (initially colored rectangles; sprites later).
- The NavGraph and FSM are pure TypeScript classes — no Phaser dependency — making them fully unit-testable.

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

### Phase 3 — Agent & Pathfinding

**Goal:** An adventurer spawns at the entrance, navigates the dungeon using A*, and exits.

**Deliverables:**
- `Pathfinder` — A* implementation over `NavGraph`; returns `null` if no path exists
- `Adventurer` FSM — states: `IDLE → PATHFINDING → MOVING → RETURNING → DONE`
- Adventurer rendered as a moving game object in `DungeonScene`
- Agent visits all reachable floor tiles before heading to exit (greedy nearest-first)

**TDD targets:**
- `Pathfinder` finds shortest path between two connected nodes
- `Pathfinder` returns `null` for disconnected nodes
- `Pathfinder` path length matches expected value for known map fixture
- `Adventurer` FSM transitions correctly through states given mock nav events
- Full traversal integration: agent reaches exit on a known seeded map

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
