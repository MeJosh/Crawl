import { describe, it, expect } from 'vitest';
import { WaypointGraph } from '@/world/WaypointGraph';
import { MapGenerator } from '@/world/MapGenerator';
import { NavGraph } from '@/world/NavGraph';
import { Pathfinder } from '@/agents/Pathfinder';

function makeWaypointGraph(seed: string, cfg?: { width: number; height: number; minSplitSize: number }) {
  const map = new MapGenerator(seed, cfg).generate();
  const navGraph = new NavGraph(map);
  const pf = new Pathfinder();
  return { wpGraph: new WaypointGraph(map, navGraph, pf), map, navGraph };
}

// 20×15, minSplitSize=8 → always exactly 2 rooms (one split only)
const TWO_ROOM_CFG = { width: 20, height: 15, minSplitSize: 8 };

describe('WaypointGraph', () => {
  describe('node count', () => {
    it('has at least one node per room (doorways add more)', () => {
      const { wpGraph, map } = makeWaypointGraph('node-count', TWO_ROOM_CFG);
      expect(wpGraph.size).toBeGreaterThanOrEqual(map.rooms.length);
    });

    it('two-room dungeon has doorway nodes between the rooms', () => {
      const { wpGraph, map } = makeWaypointGraph('doorway-check', TWO_ROOM_CFG);
      const doorways = wpGraph.getAllNodes().filter(n => n.type === 'doorway');
      // One connection → two doorways (one per room side), unless rooms are adjacent
      expect(wpGraph.size).toBeGreaterThan(map.rooms.length);
      expect(doorways.length).toBeGreaterThan(0);
    });

    it('full dungeon has more nodes than rooms (doorways added)', () => {
      const { wpGraph, map } = makeWaypointGraph('crawl-prototype');
      expect(wpGraph.size).toBeGreaterThan(map.rooms.length);
    });
  });

  describe('entrance and exit', () => {
    it('entrance node has type entrance', () => {
      const { wpGraph } = makeWaypointGraph('entry-exit', TWO_ROOM_CFG);
      const node = wpGraph.getNode(wpGraph.getEntranceId())!;
      expect(node.type).toBe('entrance');
    });

    it('exit node has type exit', () => {
      const { wpGraph } = makeWaypointGraph('entry-exit', TWO_ROOM_CFG);
      const node = wpGraph.getNode(wpGraph.getExitId())!;
      expect(node.type).toBe('exit');
    });

    it('entrance and exit are different nodes', () => {
      const { wpGraph } = makeWaypointGraph('diff-nodes', TWO_ROOM_CFG);
      expect(wpGraph.getEntranceId()).not.toBe(wpGraph.getExitId());
    });
  });

  describe('edges', () => {
    it('every node has at least one edge', () => {
      const { wpGraph } = makeWaypointGraph('edges', TWO_ROOM_CFG);
      for (const node of wpGraph.getAllNodes()) {
        expect(wpGraph.getEdges(node.id).length).toBeGreaterThan(0);
      }
    });

    it('edges are bidirectional', () => {
      const { wpGraph } = makeWaypointGraph('bidir');
      for (const node of wpGraph.getAllNodes()) {
        for (const edge of wpGraph.getEdges(node.id)) {
          const reverseEdges = wpGraph.getEdges(edge.toId);
          expect(reverseEdges.some(e => e.toId === node.id)).toBe(true);
        }
      }
    });

    it('tile paths in edges are non-empty', () => {
      const { wpGraph } = makeWaypointGraph('tile-paths');
      for (const node of wpGraph.getAllNodes()) {
        for (const edge of wpGraph.getEdges(node.id)) {
          expect(edge.tilePath.length).toBeGreaterThan(0);
        }
      }
    });

    it('edge cost matches tilePath.length - 1', () => {
      const { wpGraph } = makeWaypointGraph('cost-check');
      for (const node of wpGraph.getAllNodes()) {
        for (const edge of wpGraph.getEdges(node.id)) {
          expect(edge.cost).toBe(edge.tilePath.length - 1);
        }
      }
    });
  });

  describe('findPath()', () => {
    it('finds a path from entrance to exit', () => {
      const { wpGraph } = makeWaypointGraph('path-find', TWO_ROOM_CFG);
      const path = wpGraph.findPath(wpGraph.getEntranceId(), wpGraph.getExitId());
      expect(path).not.toBeNull();
      expect(path![0]).toBe(wpGraph.getEntranceId());
      expect(path![path!.length - 1]).toBe(wpGraph.getExitId());
    });

    it('returns [id] when start === end', () => {
      const { wpGraph } = makeWaypointGraph('same-node');
      const id = wpGraph.getEntranceId();
      expect(wpGraph.findPath(id, id)).toEqual([id]);
    });

    it('all nodes are reachable from entrance', () => {
      const { wpGraph } = makeWaypointGraph('reachable');
      const entrance = wpGraph.getEntranceId();
      for (const node of wpGraph.getAllNodes()) {
        const path = wpGraph.findPath(entrance, node.id);
        expect(path, `node ${node.id} should be reachable from entrance`).not.toBeNull();
      }
    });
  });
});
