import Phaser from 'phaser';
import { MapGenerator, DEFAULT_MAP_CONFIG } from '@/world/MapGenerator';
import { NavGraph } from '@/world/NavGraph';
import { TILE_COLORS } from '@/world/TileTypes';

export const TILE_SIZE = 16;

export class DungeonScene extends Phaser.Scene {
  private navGraph!: NavGraph;

  constructor() {
    super({ key: 'DungeonScene' });
  }

  create(): void {
    const seed = 'crawl-prototype';
    const generator = new MapGenerator(seed, DEFAULT_MAP_CONFIG);
    const generatedMap = generator.generate();
    this.navGraph = new NavGraph(generatedMap);

    const mapPixelWidth = generatedMap.width * TILE_SIZE;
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

    // Set up camera bounds for future panning support
    this.cameras.main.setBounds(0, 0, mapPixelWidth, mapPixelHeight);

    // Debug text overlay
    this.add
      .text(8, 8, `Seed: ${seed}  Nodes: ${this.navGraph.size}`, {
        fontSize: '10px',
        color: '#aaaaaa',
        fontFamily: 'monospace',
      })
      .setScrollFactor(0); // stays fixed on screen when camera moves
  }
}
