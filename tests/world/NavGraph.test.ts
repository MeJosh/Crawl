import { describe, it, expect } from 'vitest';
import { NavGraph } from '@/world/NavGraph';
import { MapGenerator } from '@/world/MapGenerator';
import { TileType } from '@/world/TileTypes';

/** Build a NavGraph from a small hand-crafted ASCII map.
 *  'F' = Floor, 'W' = Wall, 'E' = Entrance, 'X' = Exit
 */
function graphFromAscii(rows: string[]): NavGraph {
  const charToTile: Record<string, TileType> = {
    W: TileType.Wall,
    F: TileType.Floor,
    E: TileType.Entrance,
    X: TileType.Exit,
  };
  const height = rows.length;
  const width = rows[0].length;
  const grid: TileType[][] = rows.map((row) =>
    row.split('').map((ch) => charToTile[ch] ?? TileType.Wall)
  );
  return new NavGraph({ grid, width, height, entrance: { x: 0, y: 0 }, exit: { x: 0, y: 0 } });
}

describe('NavGraph', () => {
  describe('nodeAt()', () => {
    const graph = graphFromAscii([
      'WWWWW',
      'WFFFFW', // note: 6 chars but we use 5-char rows for cleanliness
      'WFWFW',
      'WFFFFW',
      'WWWWW',
    ]);

    // Use a simpler 5x5 map
    const g = graphFromAscii([
      'WWWWW',
      'WFFFW',
      'WFWFW',
      'WFFFW',
      'WWWWW',
    ]);

    it('returns null for wall tiles', () => {
      expect(g.nodeAt(0, 0)).toBeNull(); // corner wall
      expect(g.nodeAt(2, 2)).toBeNull(); // center wall
    });

    it('returns a number for walkable tiles', () => {
      expect(g.nodeAt(1, 1)).not.toBeNull();
      expect(g.nodeAt(2, 1)).not.toBeNull();
    });

    it('returns null for out-of-bounds coordinates', () => {
      expect(g.nodeAt(-1, 0)).toBeNull();
      expect(g.nodeAt(0, -1)).toBeNull();
      expect(g.nodeAt(100, 0)).toBeNull();
    });
  });

  describe('neighbors()', () => {
    const g = graphFromAscii([
      'WWWWW',
      'WFFFW',
      'WFWFW',
      'WFFFW',
      'WWWWW',
    ]);

    it('returns only walkable neighbours', () => {
      const id = g.nodeAt(1, 1)!; // top-left floor, adjacent to walls on two sides
      const nbrs = g.neighbors(id);
      for (const nid of nbrs) {
        expect(g.isWalkableId(nid)).toBe(true);
      }
    });

    it('tile (1,1) has exactly 2 walkable neighbours: (2,1) and (1,2)', () => {
      const id = g.nodeAt(1, 1)!;
      const nbrs = g.neighbors(id);
      expect(nbrs).toHaveLength(2);
      expect(nbrs).toContain(g.nodeAt(2, 1)!);
      expect(nbrs).toContain(g.nodeAt(1, 2)!);
    });

    it('does not include out-of-bounds nodes', () => {
      // (1,1) is at the edge of the walkable area — no neighbour should be off-grid
      const id = g.nodeAt(1, 1)!;
      const nbrs = g.neighbors(id);
      for (const nid of nbrs) {
        const { x, y } = g.fromId(nid);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(g.width);
        expect(y).toBeLessThan(g.height);
      }
    });
  });

  describe('toId / fromId round-trip', () => {
    it('fromId(toId(x, y)) returns original coordinates', () => {
      const g = graphFromAscii(['WFFFW', 'WFFFW', 'WWWWW']);
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 5; x++) {
          const id = g.toId(x, y);
          expect(g.fromId(id)).toEqual({ x, y });
        }
      }
    });
  });

  describe('integration with MapGenerator', () => {
    it('graph size matches walkable tile count in generated map', () => {
      const gen = new MapGenerator('nav-test');
      const map = gen.generate();
      const graph = new NavGraph(map);
      const walkableCount = map.grid.flat().filter(t => t !== TileType.Wall).length;
      expect(graph.size).toBe(walkableCount);
    });

    it('entrance node has at least one neighbour', () => {
      const map = new MapGenerator('entrance-test').generate();
      const graph = new NavGraph(map);
      const entranceId = graph.nodeAt(map.entrance.x, map.entrance.y)!;
      expect(graph.neighbors(entranceId).length).toBeGreaterThan(0);
    });
  });
});
