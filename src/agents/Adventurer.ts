import type { NavGraph } from '@/world/NavGraph';
import type { WaypointGraph, Waypoint } from '@/world/WaypointGraph';
import { WAYPOINT_VALUES, DISTANCE_PENALTY, MIN_SCORE_DISTANCE } from '@/config';

export enum AdventurerState {
  Idle        = 'IDLE',
  Pathfinding = 'PATHFINDING',
  Moving      = 'MOVING',
  Returning   = 'RETURNING',
  Done        = 'DONE',
}

export interface AdventurerStats {
  speed: number; // tiles per second
}

export class Adventurer {
  private _state: AdventurerState = AdventurerState.Idle;
  private currentWaypointId: number;
  private readonly exitWaypointId: number;
  private waypointPath: number[] = [];   // remaining waypoints to arrive at (not including current)
  private currentTileId: number;
  private tilePathQueue: number[] = [];  // remaining tiles to step through (excludes current tile)
  private pathProgress: number = 0;      // 0–1 toward tilePathQueue[0]
  private readonly visitedWaypoints: Set<number> = new Set();
  private readonly waypointGraph: WaypointGraph;
  private readonly navGraph: NavGraph;
  readonly stats: AdventurerStats;
  private _goldCollected = 0;
  onTreasureCollected?: (waypointId: number, value: number) => void;

  constructor(
    waypointGraph: WaypointGraph,
    navGraph: NavGraph,
    stats: AdventurerStats = { speed: 5 },
  ) {
    this.waypointGraph = waypointGraph;
    this.navGraph = navGraph;
    this.stats = stats;

    const entranceId = waypointGraph.getEntranceId();
    const entranceWp = waypointGraph.getNode(entranceId)!;

    this.currentWaypointId = entranceId;
    this.exitWaypointId = waypointGraph.getExitId();
    this.currentTileId = navGraph.toId(entranceWp.x, entranceWp.y);
  }

  get state(): AdventurerState { return this._state; }
  get waypointId(): number { return this.currentWaypointId; }
  get tileId(): number { return this.currentTileId; }
  get goldCollected(): number { return this._goldCollected; }

  /** The final destination waypoint of the current plan, or null if idle/done. */
  get targetWaypointId(): number | null {
    return this.waypointPath.length > 0
      ? this.waypointPath[this.waypointPath.length - 1]
      : null;
  }

  /** The immediate next waypoint being travelled toward, or null if stationary. */
  get nextWaypointId(): number | null {
    return this.waypointPath.length > 0 ? this.waypointPath[0] : null;
  }

  /** Fractional tile-space position for smooth visual rendering. */
  getVisualPosition(): { x: number; y: number } {
    const current = this.navGraph.fromId(this.currentTileId);
    if (this.tilePathQueue.length === 0 || this.pathProgress === 0) return current;
    const next = this.navGraph.fromId(this.tilePathQueue[0]);
    return {
      x: current.x + (next.x - current.x) * this.pathProgress,
      y: current.y + (next.y - current.y) * this.pathProgress,
    };
  }

  update(deltaMs: number): void {
    switch (this._state) {
      case AdventurerState.Idle:
        this.visitedWaypoints.add(this.currentWaypointId);
        this._state = AdventurerState.Pathfinding;
        break;

      case AdventurerState.Pathfinding:
        this.computeNextPath();
        break;

      case AdventurerState.Moving:
      case AdventurerState.Returning:
        this.advanceAlongPath(deltaMs);
        break;

      case AdventurerState.Done:
        break;
    }
  }

  private computeNextPath(): void {
    const target = this.findBestNextWaypoint();

    if (target !== null) {
      const wpPath = this.waypointGraph.findPath(this.currentWaypointId, target);
      if (wpPath && wpPath.length > 1) {
        this.waypointPath = wpPath.slice(1);
        this.loadNextTileLeg();
        this._state = AdventurerState.Moving;
      } else {
        // Already at target or unreachable — mark visited and retry next update
        this.visitedWaypoints.add(target);
      }
    } else {
      // All waypoints visited — head to exit
      if (this.currentWaypointId === this.exitWaypointId) {
        this._state = AdventurerState.Done;
        return;
      }
      const wpPath = this.waypointGraph.findPath(this.currentWaypointId, this.exitWaypointId);
      if (wpPath && wpPath.length > 1) {
        this.waypointPath = wpPath.slice(1);
        this.loadNextTileLeg();
        this._state = AdventurerState.Returning;
      } else {
        this._state = AdventurerState.Done;
      }
    }
  }

  private loadNextTileLeg(): void {
    const nextWaypointId = this.waypointPath[0];
    const edge = this.waypointGraph.getEdges(this.currentWaypointId)
      .find(e => e.toId === nextWaypointId);

    if (!edge) {
      // Defensive: no edge found, skip this waypoint
      this.visitedWaypoints.add(nextWaypointId);
      this.waypointPath.shift();
      return;
    }

    this.tilePathQueue = edge.tilePath.slice(1); // exclude current tile
    this.pathProgress = 0;
  }

  private advanceAlongPath(deltaMs: number): void {
    const tilesPerMs = this.stats.speed / 1000;
    this.pathProgress += tilesPerMs * deltaMs;

    while (this.pathProgress >= 1 && this.tilePathQueue.length > 0) {
      this.pathProgress -= 1;
      this.currentTileId = this.tilePathQueue.shift()!;
    }

    if (this.tilePathQueue.length === 0) {
      this.pathProgress = 0;

      if (this.waypointPath.length > 0) {
        // Arrived at the next waypoint in the plan
        this.currentWaypointId = this.waypointPath.shift()!;
        this.visitedWaypoints.add(this.currentWaypointId);

        const arrivedWp = this.waypointGraph.getNode(this.currentWaypointId);
        if (arrivedWp?.type === 'treasure') {
          this.collectTreasure(this.currentWaypointId, arrivedWp);
        }

        if (this.waypointPath.length > 0) {
          // More waypoints remain — load the next tile leg
          this.loadNextTileLeg();
        } else {
          // Reached the final target waypoint
          this._state = this._state === AdventurerState.Returning
            ? AdventurerState.Done
            : AdventurerState.Pathfinding;
        }
      } else {
        // waypointPath already empty (shouldn't normally occur)
        this._state = this._state === AdventurerState.Returning
          ? AdventurerState.Done
          : AdventurerState.Pathfinding;
      }
    }
  }

  /**
   * Scores every unvisited, non-zero-value waypoint by value / (distance * DISTANCE_PENALTY)
   * and returns the id of the highest-scoring candidate, or null if none remain.
   * Doorways and already-visited nodes are excluded.
   */
  private findBestNextWaypoint(): number | null {
    const distances = this.waypointGraph.getDistances(this.currentWaypointId);
    let bestId: number | null = null;
    let bestScore = -1;

    for (const [id, dist] of distances) {
      if (this.visitedWaypoints.has(id)) continue;
      const wp = this.waypointGraph.getNode(id);
      if (!wp || wp.type === 'doorway') continue;

      const value = WAYPOINT_VALUES[wp.type] ?? 0;
      if (value <= 0) continue;

      const score = value / (Math.max(dist, MIN_SCORE_DISTANCE) * DISTANCE_PENALTY);
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    return bestId;
  }

  /** Collects a treasure waypoint: banks the gold, zeros the node, fires visual callback. */
  private collectTreasure(waypointId: number, wp: Waypoint): void {
    const gold = wp.value; // capture before marking collected
    this.waypointGraph.markCollected(waypointId);
    this._goldCollected += gold;
    this.onTreasureCollected?.(waypointId, gold);
  }
}
