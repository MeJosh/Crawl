import type { NavGraph } from '@/world/NavGraph';
import type { WaypointGraph } from '@/world/WaypointGraph';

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
    const target = this.findNearestUnvisitedWaypoint();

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
   * BFS over waypoint graph; returns the nearest unvisited room-type waypoint
   * (entrance / exit / room). Doorways are traversed but never returned as
   * targets — they are visited as side-effects of room-to-room travel.
   */
  private findNearestUnvisitedWaypoint(): number | null {
    const queue: number[] = [this.currentWaypointId];
    const bfsSeen = new Set<number>([this.currentWaypointId]);

    while (queue.length > 0) {
      const wpId = queue.shift()!;
      const wp = this.waypointGraph.getNode(wpId);
      const isRoom = wp && wp.type !== 'doorway';
      if (isRoom && !this.visitedWaypoints.has(wpId)) return wpId;
      for (const edge of this.waypointGraph.getEdges(wpId)) {
        if (!bfsSeen.has(edge.toId)) {
          bfsSeen.add(edge.toId);
          queue.push(edge.toId);
        }
      }
    }
    return null;
  }
}
