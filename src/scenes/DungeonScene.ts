import Phaser from 'phaser';
import { MapGenerator, DEFAULT_MAP_CONFIG, type Room } from '@/world/MapGenerator';
import { NavGraph } from '@/world/NavGraph';
import { WaypointGraph } from '@/world/WaypointGraph';
import { TILE_COLORS } from '@/world/TileTypes';
import { Adventurer, AdventurerState } from '@/agents/Adventurer';
import { Pathfinder } from '@/agents/Pathfinder';

export const TILE_SIZE = 16;

const WAYPOINT_COLORS: Record<string, number> = {
  entrance: 0x40a040,
  exit:     0xa04040,
  room:     0xff8800,
  doorway:  0x8899bb,
};

export class DungeonScene extends Phaser.Scene {
  private navGraph!: NavGraph;
  private waypointGraph!: WaypointGraph;
  private rooms: Room[] = [];
  private adventurer!: Adventurer;
  private adventurerRect!: Phaser.GameObjects.Rectangle;
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private highlightGraphics!: Phaser.GameObjects.Graphics;
  private overlayLabels: Phaser.GameObjects.Text[] = [];
  private overlayVisible = false;
  private treasureVisuals = new Map<number, Phaser.GameObjects.Rectangle>();
  private goldText!: Phaser.GameObjects.Text;
  private roomOverlayGraphics!: Phaser.GameObjects.Graphics;
  private roomOverlayLabels: Phaser.GameObjects.Text[] = [];
  private roomOverlayVisible = false;

  constructor() {
    super({ key: 'DungeonScene' });
  }

  create(): void {
    const seed = 'crawl-prototype';
    const generator = new MapGenerator(seed, DEFAULT_MAP_CONFIG);
    const generatedMap = generator.generate();
    this.rooms = generatedMap.rooms;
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
      ).setAngle(45);
      this.treasureVisuals.set(wp.id, rect);
    }

    // Static overlay (edges + nodes) — toggled with O
    this.overlayGraphics = this.add.graphics();
    this.drawStaticOverlay();
    this.overlayGraphics.setVisible(false);

    // Dynamic highlight for current target node
    this.highlightGraphics = this.add.graphics();
    this.highlightGraphics.setVisible(false);

    // Room overlay — toggled with L
    this.roomOverlayGraphics = this.add.graphics();
    this.drawRoomOverlay();
    this.roomOverlayGraphics.setVisible(false);

    // Camera
    this.cameras.main.setBounds(0, 0, mapPixelWidth, mapPixelHeight);

    // Debug HUD
    this.add
      .text(8, 8, `Seed: ${seed}  Waypoints: ${this.waypointGraph.size}  [O] graph  [L] rooms`, {
        fontSize: '10px',
        color: '#aaaaaa',
        fontFamily: 'monospace',
      })
      .setScrollFactor(0);

    this.goldText = this.add
      .text(8, 20, 'Gold: 0', { fontSize: '10px', color: '#ffd700', fontFamily: 'monospace' })
      .setScrollFactor(0);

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
    );

    this.cameras.main.startFollow(this.adventurerRect, true, 0.1, 0.1);

    this.input.keyboard!.on('keydown-O', () => {
      this.overlayVisible = !this.overlayVisible;
      this.overlayGraphics.setVisible(this.overlayVisible);
      this.highlightGraphics.setVisible(this.overlayVisible);
      for (const label of this.overlayLabels) label.setVisible(this.overlayVisible);
    });

    this.input.keyboard!.on('keydown-L', () => {
      this.roomOverlayVisible = !this.roomOverlayVisible;
      this.roomOverlayGraphics.setVisible(this.roomOverlayVisible);
      for (const label of this.roomOverlayLabels) label.setVisible(this.roomOverlayVisible);
    });
  }

  update(_time: number, delta: number): void {
    this.goldText.setText(`Gold: ${this.adventurer.goldCollected}`);

    if (this.adventurer.state !== AdventurerState.Done) {
      this.adventurer.update(delta);
      const pos = this.adventurer.getVisualPosition();
      this.adventurerRect.setPosition(
        pos.x * TILE_SIZE + TILE_SIZE / 2,
        pos.y * TILE_SIZE + TILE_SIZE / 2,
      );
    }

    // Update dynamic highlights whenever overlay is visible
    if (this.overlayVisible) {
      this.highlightGraphics.clear();
      const half = TILE_SIZE / 2;

      // Active path segment — draw tile path in bright cyan
      const fromId = this.adventurer.waypointId;
      const toId   = this.adventurer.nextWaypointId;
      if (toId !== null) {
        const activeEdge = this.waypointGraph.getEdges(fromId).find(e => e.toId === toId);
        if (activeEdge && activeEdge.tilePath.length >= 2) {
          this.highlightGraphics.lineStyle(2, 0x00ffff, 0.9);
          this.highlightGraphics.beginPath();
          for (let i = 0; i < activeEdge.tilePath.length; i++) {
            const { x, y } = this.navGraph.fromId(activeEdge.tilePath[i]);
            const px = x * TILE_SIZE + half;
            const py = y * TILE_SIZE + half;
            if (i === 0) this.highlightGraphics.moveTo(px, py);
            else this.highlightGraphics.lineTo(px, py);
          }
          this.highlightGraphics.strokePath();
        }
      }

      // Target node circle
      const targetId = this.adventurer.targetWaypointId;
      if (targetId !== null) {
        const wp = this.waypointGraph.getNode(targetId);
        if (wp) {
          this.highlightGraphics.fillStyle(0x00ffff, 1);
          this.highlightGraphics.fillCircle(wp.x * TILE_SIZE + half, wp.y * TILE_SIZE + half, 6);
        }
      }
    }
  }

  private drawRoomOverlay(): void {
    // Visually distinct hues spread evenly around the colour wheel
    const PALETTE = [
      0xe74c3c, 0x3498db, 0x2ecc71, 0xf39c12, 0x9b59b6,
      0x1abc9c, 0xe91e63, 0xcddc39, 0x00bcd4, 0xff5722,
      0x8bc34a, 0xff9800, 0x673ab7, 0x03a9f4, 0xf06292,
    ];

    this.rooms.forEach((room, idx) => {
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : `R${idx}`;
      const color = PALETTE[idx % PALETTE.length];

      // Semi-transparent fill
      this.roomOverlayGraphics.fillStyle(color, 0.18);
      this.roomOverlayGraphics.fillRect(
        room.x * TILE_SIZE,
        room.y * TILE_SIZE,
        room.width  * TILE_SIZE,
        room.height * TILE_SIZE,
      );

      // Thin border
      this.roomOverlayGraphics.lineStyle(1, color, 0.6);
      this.roomOverlayGraphics.strokeRect(
        room.x * TILE_SIZE,
        room.y * TILE_SIZE,
        room.width  * TILE_SIZE,
        room.height * TILE_SIZE,
      );

      // Label in the bottom-right corner of the room
      const label = this.add.text(
        (room.x + room.width)  * TILE_SIZE - 2,
        (room.y + room.height) * TILE_SIZE - 10,
        letter,
        { fontSize: '9px', color: `#${color.toString(16).padStart(6, '0')}`, fontFamily: 'monospace' },
      ).setOrigin(1, 0).setVisible(false);
      this.roomOverlayLabels.push(label);
    });
  }

  /**
   * Builds human-readable labels for debugging:
   *   room-center nodes  → A0, B0, C0, …
   *   doorway nodes      → A1, A2, … (letter from connected room-center, counter per room)
   */
  private buildNodeLabels(): Map<number, string> {
    const labels = new Map<number, string>();
    const roomCounters = new Map<number, number>(); // roomNodeId → next doorway suffix

    // Assign A0/B0/… to room-center nodes in ID order
    const roomNodes = this.waypointGraph.getAllNodes()
      .filter(n => n.type !== 'doorway')
      .sort((a, b) => a.id - b.id);

    roomNodes.forEach((node, idx) => {
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : `R${idx}`;
      labels.set(node.id, `${letter}0`);
      roomCounters.set(node.id, 1);
    });

    // Assign A1/A2/… to doorway nodes based on their room-center neighbor
    for (const node of this.waypointGraph.getAllNodes()) {
      if (node.type !== 'doorway') continue;
      const roomNeighbor = this.waypointGraph.getEdges(node.id)
        .map(e => this.waypointGraph.getNode(e.toId))
        .find(n => n && n.type !== 'doorway');
      if (roomNeighbor) {
        const letter = (labels.get(roomNeighbor.id) ?? '?')[0];
        const n = roomCounters.get(roomNeighbor.id) ?? 1;
        labels.set(node.id, `${letter}${n}`);
        roomCounters.set(roomNeighbor.id, n + 1);
      } else {
        labels.set(node.id, `?${node.id}`);
      }
    }

    return labels;
  }

  private drawStaticOverlay(): void {
    const g = this.overlayGraphics;
    const half = TILE_SIZE / 2;
    const nodeLabels = this.buildNodeLabels();

    // Edges: draw the actual tile path so lines follow corridors, not walls
    g.lineStyle(1, 0x4488cc, 0.65);
    const drawn = new Set<string>();
    for (const node of this.waypointGraph.getAllNodes()) {
      for (const edge of this.waypointGraph.getEdges(node.id)) {
        const key = [Math.min(node.id, edge.toId), Math.max(node.id, edge.toId)].join('-');
        if (drawn.has(key)) continue;
        drawn.add(key);

        const { tilePath } = edge;
        if (tilePath.length < 2) continue;
        g.beginPath();
        for (let i = 0; i < tilePath.length; i++) {
          const { x, y } = this.navGraph.fromId(tilePath[i]);
          const px = x * TILE_SIZE + half;
          const py = y * TILE_SIZE + half;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.strokePath();
      }
    }

    // Nodes on top — doorways drawn smaller than room nodes
    for (const node of this.waypointGraph.getAllNodes()) {
      const color = WAYPOINT_COLORS[node.type];
      const radius = node.type === 'doorway' ? 3 : 5;
      g.fillStyle(color, 0.85);
      g.fillCircle(node.x * TILE_SIZE + half, node.y * TILE_SIZE + half, radius);

      // Room-based label (A0, A1, B0, …) offset slightly above-right of the circle
      const label = this.add.text(
        node.x * TILE_SIZE + half + 5,
        node.y * TILE_SIZE + 1,
        nodeLabels.get(node.id) ?? String(node.id),
        { fontSize: '8px', color: '#ffffff', fontFamily: 'monospace' },
      ).setVisible(false);
      this.overlayLabels.push(label);
    }
  }
}
