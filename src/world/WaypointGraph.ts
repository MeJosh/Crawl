import type { GeneratedMap, Room } from './MapGenerator';
import type { NavGraph } from './NavGraph';
import type { Pathfinder } from '../agents/Pathfinder';

export interface Waypoint {
  id: number;
  x: number; // tile coords
  y: number;
  type: 'entrance' | 'exit' | 'room' | 'doorway';
}

export interface WaypointEdge {
  toId: number;
  tilePath: number[]; // NavGraph tile node IDs, source → destination (inclusive)
  cost: number;       // = tilePath.length - 1
}

function isInRoom(x: number, y: number, room: Room): boolean {
  return x >= room.x && x < room.x + room.width &&
         y >= room.y && y < room.y + room.height;
}

/**
 * Find the index of the last tile in `path` that is still inside `room`,
 * walking forward from the start. Stops searching once the first tile
 * outside the room is encountered (BSP corridors don't re-enter the origin room).
 */
function findLastInsideRoom(path: number[], room: Room, navGraph: NavGraph): number {
  let lastIdx = 0;
  for (let i = 0; i < path.length; i++) {
    const { x, y } = navGraph.fromId(path[i]);
    if (isInRoom(x, y, room)) {
      lastIdx = i;
    } else {
      break;
    }
  }
  return lastIdx;
}

/**
 * Find the index of the first tile in `path` that is inside `room`,
 * walking backward from the end.
 */
function findFirstInsideRoomFromEnd(path: number[], room: Room, navGraph: NavGraph): number {
  let firstIdx = path.length - 1;
  for (let i = path.length - 1; i >= 0; i--) {
    const { x, y } = navGraph.fromId(path[i]);
    if (isInRoom(x, y, room)) {
      firstIdx = i;
    } else {
      break;
    }
  }
  return firstIdx;
}

export class WaypointGraph {
  private nodes = new Map<number, Waypoint>();
  private edgeMap = new Map<number, WaypointEdge[]>();
  private nextId: number; // doorway IDs start after room IDs
  /** Deduplicates doorway nodes: multiple corridors exiting the same tile share one node. */
  private tileIdToDoorwayId = new Map<number, number>();

  constructor(map: GeneratedMap, navGraph: NavGraph, pathfinder: Pathfinder) {
    // Room center waypoints — IDs equal their room index so getEntranceId/getExitId stay simple
    this.nextId = map.rooms.length;
    map.rooms.forEach((room: Room, idx: number) => {
      const x = Math.floor(room.x + room.width / 2);
      const y = Math.floor(room.y + room.height / 2);
      let type: Waypoint['type'] = 'room';
      if (idx === map.entranceRoomIdx) type = 'entrance';
      else if (idx === map.exitRoomIdx) type = 'exit';
      this.nodes.set(idx, { id: idx, x, y, type });
      this.edgeMap.set(idx, []);
    });

    // For each BSP room connection, build:
    //   roomCenter_A ↔ doorway_A  (within room A)
    //   doorway_A    ↔ doorway_B  (through corridor)
    //   doorway_B    ↔ roomCenter_B (within room B)
    for (const [fromIdx, toIdx] of map.roomConnections) {
      this.addRoomConnection(fromIdx, toIdx, map.rooms, navGraph, pathfinder);
    }
  }

  private addRoomConnection(
    fromIdx: number,
    toIdx: number,
    rooms: Room[],
    navGraph: NavGraph,
    pathfinder: Pathfinder,
  ): void {
    const roomA = rooms[fromIdx];
    const roomB = rooms[toIdx];
    const centerAWp = this.nodes.get(fromIdx)!;
    const centerBWp = this.nodes.get(toIdx)!;

    const centerATile = navGraph.nodeAt(centerAWp.x, centerAWp.y);
    const centerBTile = navGraph.nodeAt(centerBWp.x, centerBWp.y);
    if (centerATile === null || centerBTile === null) return;

    const fullPath = pathfinder.findPath(navGraph, centerATile, centerBTile);
    if (!fullPath || fullPath.length < 2) return;

    const aDoorwayIdx = findLastInsideRoom(fullPath, roomA, navGraph);
    const bDoorwayIdx = findFirstInsideRoomFromEnd(fullPath, roomB, navGraph);

    // If the doorway indices overlap there is no meaningful corridor segment —
    // fall back to a single direct edge between room centers.
    if (aDoorwayIdx >= bDoorwayIdx) {
      this.addBidirectionalEdge(fromIdx, toIdx, fullPath);
      return;
    }

    // Get or create doorway nodes, deduplicating by tile position.
    // If two corridors from the same room exit through the same tile, they share
    // one doorway node rather than having two invisible overlapping nodes.
    const aDoorwayId = this.getOrCreateDoorway(fullPath[aDoorwayIdx], navGraph);
    const bDoorwayId = this.getOrCreateDoorway(fullPath[bDoorwayIdx], navGraph);

    // roomCenter_A ↔ doorway_A
    this.addBidirectionalEdge(fromIdx, aDoorwayId, fullPath.slice(0, aDoorwayIdx + 1));

    // doorway_A ↔ doorway_B (corridor)
    this.addBidirectionalEdge(aDoorwayId, bDoorwayId, fullPath.slice(aDoorwayIdx, bDoorwayIdx + 1));

    // doorway_B ↔ roomCenter_B
    this.addBidirectionalEdge(bDoorwayId, toIdx, fullPath.slice(bDoorwayIdx));
  }

  /** Returns an existing doorway node at this tile or creates a new one. */
  private getOrCreateDoorway(tileId: number, navGraph: NavGraph): number {
    if (this.tileIdToDoorwayId.has(tileId)) return this.tileIdToDoorwayId.get(tileId)!;
    const { x, y } = navGraph.fromId(tileId);
    const id = this.nextId++;
    this.nodes.set(id, { id, x, y, type: 'doorway' });
    this.edgeMap.set(id, []);
    this.tileIdToDoorwayId.set(tileId, id);
    return id;
  }

  /** Adds an edge only if one with the same toId doesn't already exist. */
  private addEdge(fromId: number, toId: number, path: number[]): void {
    const edges = this.edgeMap.get(fromId)!;
    if (!edges.some(e => e.toId === toId)) {
      edges.push({ toId, tilePath: path, cost: path.length - 1 });
    }
  }

  private addBidirectionalEdge(fromId: number, toId: number, path: number[]): void {
    if (path.length === 0) return;
    this.addEdge(fromId, toId, path);
    this.addEdge(toId, fromId, [...path].reverse());
  }

  getNode(id: number): Waypoint | undefined {
    return this.nodes.get(id);
  }

  getAllNodes(): Waypoint[] {
    return Array.from(this.nodes.values());
  }

  getEdges(id: number): WaypointEdge[] {
    return this.edgeMap.get(id) ?? [];
  }

  get size(): number {
    return this.nodes.size;
  }

  getEntranceId(): number {
    for (const [id, wp] of this.nodes) {
      if (wp.type === 'entrance') return id;
    }
    return 0;
  }

  getExitId(): number {
    for (const [id, wp] of this.nodes) {
      if (wp.type === 'exit') return id;
    }
    return this.nodes.size - 1;
  }

  /** Dijkstra over waypoints; returns array of waypoint ids or null. */
  findPath(fromId: number, toId: number): number[] | null {
    if (fromId === toId) return [fromId];

    const dist = new Map<number, number>();
    const prev = new Map<number, number>();
    const unvisited = new Set<number>(this.nodes.keys());

    for (const id of this.nodes.keys()) dist.set(id, Infinity);
    dist.set(fromId, 0);

    while (unvisited.size > 0) {
      let current = -1;
      let minDist = Infinity;
      for (const id of unvisited) {
        const d = dist.get(id) ?? Infinity;
        if (d < minDist) { minDist = d; current = id; }
      }
      if (current === -1 || minDist === Infinity) break;
      if (current === toId) break;
      unvisited.delete(current);

      for (const edge of this.getEdges(current)) {
        if (!unvisited.has(edge.toId)) continue;
        const alt = (dist.get(current) ?? Infinity) + edge.cost;
        if (alt < (dist.get(edge.toId) ?? Infinity)) {
          dist.set(edge.toId, alt);
          prev.set(edge.toId, current);
        }
      }
    }

    if (fromId !== toId && !prev.has(toId)) return null;
    const path: number[] = [];
    let node = toId;
    while (node !== fromId) {
      path.unshift(node);
      if (!prev.has(node)) return null;
      node = prev.get(node)!;
    }
    path.unshift(fromId);
    return path;
  }
}
