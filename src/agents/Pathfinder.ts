import type { NavGraph } from '@/world/NavGraph';

export class Pathfinder {
  /**
   * Returns an array of node ids from `fromId` to `toId` (inclusive),
   * or null if no path exists.
   * If fromId === toId, returns [fromId].
   */
  findPath(graph: NavGraph, fromId: number, toId: number): number[] | null {
    if (fromId === toId) return [fromId];

    const openSet = new Set<number>([fromId]);
    const cameFrom = new Map<number, number>();
    const gScore = new Map<number, number>([[fromId, 0]]);
    const fScore = new Map<number, number>([[fromId, this.heuristic(graph, fromId, toId)]]);

    while (openSet.size > 0) {
      const current = this.lowestF(openSet, fScore);
      if (current === toId) return this.reconstructPath(cameFrom, current);

      openSet.delete(current);

      for (const neighbor of graph.neighbors(current)) {
        const tentativeG = (gScore.get(current) ?? Infinity) + 1;
        if (tentativeG < (gScore.get(neighbor) ?? Infinity)) {
          cameFrom.set(neighbor, current);
          gScore.set(neighbor, tentativeG);
          fScore.set(neighbor, tentativeG + this.heuristic(graph, neighbor, toId));
          openSet.add(neighbor);
        }
      }
    }

    return null;
  }

  private heuristic(graph: NavGraph, a: number, b: number): number {
    const pa = graph.fromId(a);
    const pb = graph.fromId(b);
    return Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y);
  }

  private lowestF(openSet: Set<number>, fScore: Map<number, number>): number {
    let lowestF = Infinity;
    let lowestId = -1;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) { lowestF = f; lowestId = id; }
    }
    return lowestId;
  }

  private reconstructPath(cameFrom: Map<number, number>, current: number): number[] {
    const path = [current];
    let node = current;
    while (cameFrom.has(node)) {
      node = cameFrom.get(node)!;
      path.unshift(node);
    }
    return path;
  }
}
