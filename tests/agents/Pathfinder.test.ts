import { describe, it, expect } from 'vitest';
import { Pathfinder } from '@/agents/Pathfinder';
import { NavGraph } from '@/world/NavGraph';
import { TileType } from '@/world/TileTypes';
import type { GeneratedMap } from '@/world/MapGenerator';

function makeMap(rows: string[]): GeneratedMap {
  const charToTile: Record<string, TileType> = {
    W: TileType.Wall, F: TileType.Floor, E: TileType.Entrance, X: TileType.Exit,
  };
  const height = rows.length;
  const width = rows[0].length;
  const grid = rows.map(row => row.split('').map(ch => charToTile[ch] ?? TileType.Wall));
  return { grid, width, height, entrance: { x: 0, y: 0 }, exit: { x: width - 1, y: 0 } };
}

describe('Pathfinder', () => {
  const pf = new Pathfinder();

  describe('findPath()', () => {
    it('returns [id] when start === end', () => {
      const graph = new NavGraph(makeMap(['FFFFF']));
      const id = graph.nodeAt(2, 0)!;
      expect(pf.findPath(graph, id, id)).toEqual([id]);
    });

    it('finds a direct path between adjacent nodes', () => {
      const graph = new NavGraph(makeMap(['FF']));
      const a = graph.nodeAt(0, 0)!;
      const b = graph.nodeAt(1, 0)!;
      expect(pf.findPath(graph, a, b)).toEqual([a, b]);
    });

    it('finds the shortest path on a linear graph', () => {
      // F F F F F  (5 tiles wide, 1 tile tall)
      const graph = new NavGraph(makeMap(['FFFFF']));
      const start = graph.nodeAt(0, 0)!;
      const end   = graph.nodeAt(4, 0)!;
      const path  = pf.findPath(graph, start, end)!;
      expect(path).not.toBeNull();
      expect(path.length).toBe(5); // [0,1,2,3,4]
      expect(path[0]).toBe(start);
      expect(path[path.length - 1]).toBe(end);
    });

    it('returns null when nodes are disconnected', () => {
      // F F W F F — wall in middle splits the graph
      const graph = new NavGraph(makeMap(['FFWFF']));
      const left  = graph.nodeAt(0, 0)!;
      const right = graph.nodeAt(4, 0)!;
      expect(pf.findPath(graph, left, right)).toBeNull();
    });

    it('finds a path through a maze', () => {
      const graph = new NavGraph(makeMap([
        'WWWWW',
        'WFFFFW', // intentionally asymmetric rows will fail — use 5-wide
        'WWWWW',
      ]));
      // Use a proper 5-wide map
      const g2 = new NavGraph(makeMap([
        'WWWWW',
        'WFFFW',
        'WWWWW',
      ]));
      const a = g2.nodeAt(1, 1)!;
      const b = g2.nodeAt(3, 1)!;
      const path = pf.findPath(g2, a, b)!;
      expect(path).not.toBeNull();
      expect(path.length).toBe(3); // (1,1)→(2,1)→(3,1)
    });

    it('each consecutive pair in the returned path are neighbours', () => {
      const graph = new NavGraph(makeMap([
        'FFFFF',
        'FWWWF',
        'FFFFF',
      ]));
      const start = graph.nodeAt(0, 0)!;
      const end   = graph.nodeAt(4, 2)!;
      const path  = pf.findPath(graph, start, end)!;
      expect(path).not.toBeNull();
      for (let i = 0; i < path.length - 1; i++) {
        const nbrs = graph.neighbors(path[i]);
        expect(nbrs).toContain(path[i + 1]);
      }
    });

    it('path starts at fromId and ends at toId', () => {
      const graph = new NavGraph(makeMap(['FFFFF']));
      const from = graph.nodeAt(0, 0)!;
      const to   = graph.nodeAt(4, 0)!;
      const path = pf.findPath(graph, from, to)!;
      expect(path[0]).toBe(from);
      expect(path[path.length - 1]).toBe(to);
    });
  });
});
