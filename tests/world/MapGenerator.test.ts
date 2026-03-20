import { describe, it, expect } from 'vitest';
import { MapGenerator, DEFAULT_MAP_CONFIG } from '@/world/MapGenerator';
import { TileType, isWalkable } from '@/world/TileTypes';

function countTile(grid: TileType[][], type: TileType): number {
  return grid.flat().filter((t) => t === type).length;
}

function findTiles(grid: TileType[][], type: TileType): { x: number; y: number }[] {
  const result: { x: number; y: number }[] = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === type) result.push({ x, y });
    }
  }
  return result;
}

function bfsReachable(grid: TileType[][], start: { x: number; y: number }): Set<string> {
  const height = grid.length;
  const width = grid[0].length;
  const visited = new Set<string>();
  const queue = [start];
  visited.add(`${start.x},${start.y}`);

  while (queue.length > 0) {
    const { x, y } = queue.shift()!;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height && !visited.has(key) && isWalkable(grid[ny][nx])) {
        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return visited;
}

describe('MapGenerator', () => {
  describe('grid dimensions', () => {
    it('generates a grid of the correct size', () => {
      const gen = new MapGenerator('test-seed');
      const { grid, width, height } = gen.generate();
      expect(grid.length).toBe(height);
      expect(grid[0].length).toBe(width);
      expect(width).toBe(DEFAULT_MAP_CONFIG.width);
      expect(height).toBe(DEFAULT_MAP_CONFIG.height);
    });
  });

  describe('entrance and exit', () => {
    it('contains exactly one entrance tile', () => {
      const { grid } = new MapGenerator('abc').generate();
      expect(countTile(grid, TileType.Entrance)).toBe(1);
    });

    it('contains exactly one exit tile', () => {
      const { grid } = new MapGenerator('abc').generate();
      expect(countTile(grid, TileType.Exit)).toBe(1);
    });

    it('returns entrance coords that match the entrance tile in the grid', () => {
      const { grid, entrance } = new MapGenerator('def').generate();
      expect(grid[entrance.y][entrance.x]).toBe(TileType.Entrance);
    });

    it('returns exit coords that match the exit tile in the grid', () => {
      const { grid, exit } = new MapGenerator('def').generate();
      expect(grid[exit.y][exit.x]).toBe(TileType.Exit);
    });

    it('entrance and exit are at different positions', () => {
      const { entrance, exit } = new MapGenerator('ghi').generate();
      expect(entrance.x !== exit.x || entrance.y !== exit.y).toBe(true);
    });
  });

  describe('connectivity', () => {
    it('all walkable tiles are reachable from the entrance', () => {
      const { grid, entrance } = new MapGenerator('seed-connect').generate();
      const reachable = bfsReachable(grid, entrance);
      const allWalkable: { x: number; y: number }[] = [];
      for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[y].length; x++) {
          if (isWalkable(grid[y][x])) allWalkable.push({ x, y });
        }
      }
      for (const tile of allWalkable) {
        expect(reachable.has(`${tile.x},${tile.y}`), `tile (${tile.x},${tile.y}) should be reachable`).toBe(true);
      }
    });

    it('exit is reachable from entrance', () => {
      const { grid, entrance, exit } = new MapGenerator('seed-exit').generate();
      const reachable = bfsReachable(grid, entrance);
      expect(reachable.has(`${exit.x},${exit.y}`)).toBe(true);
    });
  });

  describe('determinism', () => {
    it('same seed produces identical grids', () => {
      const grid1 = new MapGenerator('same-seed').generate().grid;
      const grid2 = new MapGenerator('same-seed').generate().grid;
      expect(grid1).toEqual(grid2);
    });

    it('different seeds produce different grids', () => {
      const grid1 = new MapGenerator('seed-a').generate().grid.flat();
      const grid2 = new MapGenerator('seed-b').generate().grid.flat();
      expect(grid1).not.toEqual(grid2);
    });

    it('produces a consistent layout for a known seed (regression snapshot)', () => {
      const { grid, entrance, exit } = new MapGenerator('crawl-prototype').generate();
      expect({ entrance, exit, tileCount: grid.flat().filter(t => t !== TileType.Wall).length }).toMatchSnapshot();
    });
  });

  describe('tile constraints', () => {
    it('no gold tiles are placed by the map generator', () => {
      const { grid } = new MapGenerator('gold-test').generate();
      expect(countTile(grid, TileType.Gold)).toBe(0);
    });

    it('entrance and exit are always walkable tile types', () => {
      for (const seed of ['s1', 's2', 's3', 's4', 's5']) {
        const { grid, entrance, exit } = new MapGenerator(seed).generate();
        expect(isWalkable(grid[entrance.y][entrance.x])).toBe(true);
        expect(isWalkable(grid[exit.y][exit.x])).toBe(true);
      }
    });
  });
});
