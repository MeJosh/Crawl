import Phaser from 'phaser';
import { MapGenerator, DEFAULT_MAP_CONFIG } from '@/world/MapGenerator';
import { NavGraph } from '@/world/NavGraph';
import { WaypointGraph } from '@/world/WaypointGraph';
import { TILE_COLORS } from '@/world/TileTypes';
import { Adventurer, AdventurerState } from '@/agents/Adventurer';
import { Pathfinder } from '@/agents/Pathfinder';
import { DebugOverlay } from './DebugOverlay';
import { DarknessLayer } from './DarknessLayer';
import { DEPTH } from './depths';
import { TORCH_RADIUS_TILES } from '@/config';

export const TILE_SIZE = 16;

export class DungeonScene extends Phaser.Scene {
  private navGraph!: NavGraph;
  private waypointGraph!: WaypointGraph;
  private adventurer!: Adventurer;
  private adventurerRect!: Phaser.GameObjects.Rectangle;
  private treasureVisuals = new Map<number, Phaser.GameObjects.Rectangle>();
  private goldText!: Phaser.GameObjects.Text;
  private debugOverlay!: DebugOverlay;
  private darknessLayer!: DarknessLayer;

  constructor() {
    super({ key: 'DungeonScene' });
  }

  create(): void {
    const seed = 'crawl-prototype';
    const generator = new MapGenerator(seed, DEFAULT_MAP_CONFIG);
    const generatedMap = generator.generate();
    this.navGraph = new NavGraph(generatedMap);

    const mapPixelWidth  = generatedMap.width  * TILE_SIZE;
    const mapPixelHeight = generatedMap.height * TILE_SIZE;

    // Draw tiles
    const graphics = this.add.graphics();
    for (let y = 0; y < generatedMap.height; y++) {
      for (let x = 0; x < generatedMap.width; x++) {
        const tile = generatedMap.grid[y][x];
        graphics.fillStyle(TILE_COLORS[tile], 1);
        graphics.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE - 1, TILE_SIZE - 1);
      }
    }

    // Build waypoint graph
    const pathfinder = new Pathfinder();
    this.waypointGraph = new WaypointGraph(generatedMap, this.navGraph, pathfinder);

    // Treasure visuals — small orange diamonds, one per treasure waypoint
    for (const wp of this.waypointGraph.getAllNodes()) {
      if (wp.type !== 'treasure') continue;
      const rect = this.add.rectangle(
        wp.x * TILE_SIZE + TILE_SIZE / 2,
        wp.y * TILE_SIZE + TILE_SIZE / 2,
        7, 7,
        0xffa500,
      ).setAngle(45).setDepth(DEPTH.OBJECTS);
      this.treasureVisuals.set(wp.id, rect);
    }

    // Debug overlays (O = waypoint graph, L = room bounds)
    this.debugOverlay = new DebugOverlay(this, this.waypointGraph, this.navGraph, generatedMap.rooms, TILE_SIZE);

    // Darkness / torch layer (K to toggle)
    this.darknessLayer = new DarknessLayer(this, mapPixelWidth, mapPixelHeight);

    // Camera
    this.cameras.main.setBounds(0, 0, mapPixelWidth, mapPixelHeight);

    // HUD
    this.add
      .text(8, 8, `Seed: ${seed}`, { fontSize: '10px', color: '#aaaaaa', fontFamily: 'monospace' })
      .setScrollFactor(0)
      .setDepth(DEPTH.UI);

    this.goldText = this.add
      .text(8, 20, 'Gold: 0', { fontSize: '10px', color: '#ffd700', fontFamily: 'monospace' })
      .setScrollFactor(0)
      .setDepth(DEPTH.UI);

    // Adventurer
    this.adventurer = new Adventurer(this.waypointGraph, this.navGraph, { speed: 8 });

    this.adventurer.onTreasureCollected = (waypointId) => {
      const visual = this.treasureVisuals.get(waypointId);
      if (visual) {
        visual.destroy();
        this.treasureVisuals.delete(waypointId);
      }
    };

    const entranceWp = this.waypointGraph.getNode(this.waypointGraph.getEntranceId())!;
    this.adventurerRect = this.add.rectangle(
      entranceWp.x * TILE_SIZE + TILE_SIZE / 2,
      entranceWp.y * TILE_SIZE + TILE_SIZE / 2,
      TILE_SIZE - 2,
      TILE_SIZE - 2,
      0xffff00,
    ).setDepth(DEPTH.OBJECTS);

    this.cameras.main.startFollow(this.adventurerRect, true, 0.1, 0.1);
  }

  update(time: number, delta: number): void {
    this.goldText.setText(`Gold: ${this.adventurer.goldCollected}`);

    if (this.adventurer.state !== AdventurerState.Done) {
      this.adventurer.update(delta);
      const pos = this.adventurer.getVisualPosition();
      this.adventurerRect.setPosition(
        pos.x * TILE_SIZE + TILE_SIZE / 2,
        pos.y * TILE_SIZE + TILE_SIZE / 2,
      );
    }

    this.debugOverlay.update(this.adventurer);

    this.darknessLayer.setLight('player', this.adventurerRect.x, this.adventurerRect.y, TORCH_RADIUS_TILES * TILE_SIZE);
    this.darknessLayer.update(time);
  }
}
