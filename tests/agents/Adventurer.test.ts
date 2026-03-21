import { describe, it, expect } from 'vitest';
import { Adventurer, AdventurerState } from '@/agents/Adventurer';
import { WaypointGraph } from '@/world/WaypointGraph';
import { NavGraph } from '@/world/NavGraph';
import { MapGenerator } from '@/world/MapGenerator';
import { Pathfinder } from '@/agents/Pathfinder';

// 20×15, minSplitSize=8 → always exactly 2 rooms (one split only)
const TWO_ROOM_CFG = { width: 20, height: 15, minSplitSize: 8 };

function makeSetup(seed: string, cfg?: typeof TWO_ROOM_CFG) {
  const map = new MapGenerator(seed, cfg).generate();
  const navGraph = new NavGraph(map);
  const pf = new Pathfinder();
  const wpGraph = new WaypointGraph(map, navGraph, pf);
  const adv = new Adventurer(wpGraph, navGraph, { speed: 5 });
  return { adv, wpGraph, navGraph, map };
}

function runToCompletion(adv: Adventurer, deltaMs = 500, maxTicks = 50_000): boolean {
  for (let i = 0; i < maxTicks; i++) {
    if (adv.state === AdventurerState.Done) return true;
    adv.update(deltaMs);
  }
  return adv.state === AdventurerState.Done;
}

describe('Adventurer', () => {
  describe('initial state', () => {
    it('starts in IDLE state', () => {
      const { adv } = makeSetup('init', TWO_ROOM_CFG);
      expect(adv.state).toBe(AdventurerState.Idle);
    });

    it('starts at the entrance waypoint', () => {
      const { adv, wpGraph } = makeSetup('entrance-start', TWO_ROOM_CFG);
      expect(adv.waypointId).toBe(wpGraph.getEntranceId());
    });

    it('getVisualPosition() returns entrance tile position before any updates', () => {
      const { adv, wpGraph } = makeSetup('vis-pos', TWO_ROOM_CFG);
      const entranceNode = wpGraph.getNode(wpGraph.getEntranceId())!;
      expect(adv.getVisualPosition()).toEqual({ x: entranceNode.x, y: entranceNode.y });
    });
  });

  describe('state transitions', () => {
    it('transitions IDLE → PATHFINDING on first update', () => {
      const { adv } = makeSetup('fsm1', TWO_ROOM_CFG);
      adv.update(0);
      expect(adv.state).toBe(AdventurerState.Pathfinding);
    });

    it('transitions PATHFINDING → MOVING on second update', () => {
      const { adv } = makeSetup('fsm2', TWO_ROOM_CFG);
      adv.update(0);
      adv.update(0);
      expect(adv.state).toBe(AdventurerState.Moving);
    });

    it('eventually reaches DONE on a two-room dungeon', () => {
      const { adv } = makeSetup('two-room-done', TWO_ROOM_CFG);
      expect(runToCompletion(adv)).toBe(true);
    });
  });

  describe('getVisualPosition()', () => {
    it('returns a position as {x, y} numbers while moving', () => {
      // speed=5 tiles/sec → 200ms per tile; 50ms = 0.25 tile progress
      const { adv } = makeSetup('frac-pos', TWO_ROOM_CFG);
      adv.update(0);  // IDLE → PATHFINDING
      adv.update(0);  // PATHFINDING → MOVING
      adv.update(50); // partial tile advance
      const pos = adv.getVisualPosition();
      expect(typeof pos.x).toBe('number');
      expect(typeof pos.y).toBe('number');
    });
  });

  describe('integration — full dungeon traversal', () => {
    it('reaches DONE on a full seeded dungeon map', () => {
      const { adv } = makeSetup('crawl-prototype');
      expect(runToCompletion(adv, 200, 100_000)).toBe(true);
    });

    it('ends at the exit waypoint', () => {
      const { adv, wpGraph } = makeSetup('end-at-exit', TWO_ROOM_CFG);
      runToCompletion(adv);
      expect(adv.waypointId).toBe(wpGraph.getExitId());
    });

    it('visits all waypoints before completing', () => {
      const { adv, wpGraph } = makeSetup('visit-all', TWO_ROOM_CFG);
      const visited = new Set<number>();
      visited.add(adv.waypointId);
      let lastWp = adv.waypointId;
      for (let i = 0; i < 50_000 && adv.state !== AdventurerState.Done; i++) {
        adv.update(200);
        if (adv.waypointId !== lastWp) {
          lastWp = adv.waypointId;
          visited.add(lastWp);
        }
      }
      expect(visited.size).toBe(wpGraph.size);
    });
  });
});
