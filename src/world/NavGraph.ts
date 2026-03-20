import { TileType, isWalkable } from './TileTypes';
import type { GeneratedMap } from './MapGenerator';

export class NavGraph {
  private walkableSet: Set<number>;
  readonly width: number;
  readonly height: number;

  constructor(map: GeneratedMap) {
    this.width = map.width;
    this.height = map.height;
    this.walkableSet = new Set();

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (isWalkable(map.grid[y][x])) {
          this.walkableSet.add(this.toId(x, y));
        }
      }
    }
  }

  toId(x: number, y: number): number {
    return y * this.width + x;
  }

  fromId(id: number): { x: number; y: number } {
    return { x: id % this.width, y: Math.floor(id / this.width) };
  }

  /** Returns the node id if (x, y) is walkable, else null */
  nodeAt(x: number, y: number): number | null {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return null;
    const id = this.toId(x, y);
    return this.walkableSet.has(id) ? id : null;
  }

  /** Returns ids of all walkable 4-directional neighbours */
  neighbors(id: number): number[] {
    const { x, y } = this.fromId(id);
    const result: number[] = [];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const nid = this.nodeAt(nx, ny);
      if (nid !== null) result.push(nid);
    }
    return result;
  }

  get size(): number {
    return this.walkableSet.size;
  }

  isWalkableId(id: number): boolean {
    return this.walkableSet.has(id);
  }
}
