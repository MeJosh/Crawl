import Phaser from 'phaser';
import type { NavGraph } from '@/world/NavGraph';
import type { WaypointGraph } from '@/world/WaypointGraph';
import type { Room } from '@/world/MapGenerator';
import type { Adventurer } from '@/agents/Adventurer';
import { DEPTH } from './depths';

/** Set to false to completely disable all debug overlays. */
export const DEBUG_OVERLAY_ENABLED = true;

const WAYPOINT_COLORS: Record<string, number> = {
  entrance: 0x40a040,
  exit:     0xa04040,
  room:     0xff8800,
  doorway:  0x8899bb,
  treasure: 0xffd700,
};

const ROOM_PALETTE = [
  0xe74c3c, 0x3498db, 0x2ecc71, 0xf39c12, 0x9b59b6,
  0x1abc9c, 0xe91e63, 0xcddc39, 0x00bcd4, 0xff5722,
  0x8bc34a, 0xff9800, 0x673ab7, 0x03a9f4, 0xf06292,
];

export class DebugOverlay {
  private overlayGraphics?: Phaser.GameObjects.Graphics;
  private highlightGraphics?: Phaser.GameObjects.Graphics;
  private overlayLabels: Phaser.GameObjects.Text[] = [];
  private overlayVisible = false;
  private roomOverlayGraphics?: Phaser.GameObjects.Graphics;
  private roomOverlayLabels: Phaser.GameObjects.Text[] = [];
  private roomOverlayVisible = false;
  private readonly waypointGraph: WaypointGraph;
  private readonly navGraph: NavGraph;
  private readonly tileSize: number;

  constructor(
    scene: Phaser.Scene,
    waypointGraph: WaypointGraph,
    navGraph: NavGraph,
    rooms: Room[],
    tileSize: number,
  ) {
    this.waypointGraph = waypointGraph;
    this.navGraph = navGraph;
    this.tileSize = tileSize;

    if (!DEBUG_OVERLAY_ENABLED) return;

    // Waypoint graph overlay — toggled with O
    this.overlayGraphics = scene.add.graphics().setDepth(DEPTH.DEBUG);
    this.drawStaticOverlay(scene);
    this.overlayGraphics.setVisible(false);

    this.highlightGraphics = scene.add.graphics().setDepth(DEPTH.DEBUG);
    this.highlightGraphics.setVisible(false);

    // Room bounds overlay — toggled with L
    this.roomOverlayGraphics = scene.add.graphics().setDepth(DEPTH.DEBUG);
    this.drawRoomOverlay(scene, rooms);
    this.roomOverlayGraphics.setVisible(false);

    scene.input.keyboard!.on('keydown-O', () => {
      this.overlayVisible = !this.overlayVisible;
      this.overlayGraphics!.setVisible(this.overlayVisible);
      this.highlightGraphics!.setVisible(this.overlayVisible);
      for (const label of this.overlayLabels) label.setVisible(this.overlayVisible);
    });

    scene.input.keyboard!.on('keydown-L', () => {
      this.roomOverlayVisible = !this.roomOverlayVisible;
      this.roomOverlayGraphics!.setVisible(this.roomOverlayVisible);
      for (const label of this.roomOverlayLabels) label.setVisible(this.roomOverlayVisible);
    });
  }

  /** Call once per frame from the scene's update(). */
  update(adventurer: Adventurer): void {
    if (!DEBUG_OVERLAY_ENABLED || !this.overlayVisible || !this.highlightGraphics) return;

    this.highlightGraphics.clear();
    const half = this.tileSize / 2;

    // Active path segment in cyan
    const fromId = adventurer.waypointId;
    const toId   = adventurer.nextWaypointId;
    if (toId !== null) {
      const activeEdge = this.waypointGraph.getEdges(fromId).find(e => e.toId === toId);
      if (activeEdge && activeEdge.tilePath.length >= 2) {
        this.highlightGraphics.lineStyle(2, 0x00ffff, 0.9);
        this.highlightGraphics.beginPath();
        for (let i = 0; i < activeEdge.tilePath.length; i++) {
          const { x, y } = this.navGraph.fromId(activeEdge.tilePath[i]);
          const px = x * this.tileSize + half;
          const py = y * this.tileSize + half;
          if (i === 0) this.highlightGraphics.moveTo(px, py);
          else this.highlightGraphics.lineTo(px, py);
        }
        this.highlightGraphics.strokePath();
      }
    }

    // Target node circle
    const targetId = adventurer.targetWaypointId;
    if (targetId !== null) {
      const wp = this.waypointGraph.getNode(targetId);
      if (wp) {
        this.highlightGraphics.fillStyle(0x00ffff, 1);
        this.highlightGraphics.fillCircle(wp.x * this.tileSize + half, wp.y * this.tileSize + half, 6);
      }
    }
  }

  private drawRoomOverlay(scene: Phaser.Scene, rooms: Room[]): void {
    const g = this.roomOverlayGraphics!;
    rooms.forEach((room, idx) => {
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : `R${idx}`;
      const color = ROOM_PALETTE[idx % ROOM_PALETTE.length];

      g.fillStyle(color, 0.18);
      g.fillRect(room.x * this.tileSize, room.y * this.tileSize, room.width * this.tileSize, room.height * this.tileSize);
      g.lineStyle(1, color, 0.6);
      g.strokeRect(room.x * this.tileSize, room.y * this.tileSize, room.width * this.tileSize, room.height * this.tileSize);

      const label = scene.add.text(
        (room.x + room.width)  * this.tileSize - 2,
        (room.y + room.height) * this.tileSize - 10,
        letter,
        { fontSize: '9px', color: `#${color.toString(16).padStart(6, '0')}`, fontFamily: 'monospace' },
      ).setOrigin(1, 0).setDepth(DEPTH.DEBUG).setVisible(false);
      this.roomOverlayLabels.push(label);
    });
  }

  private buildNodeLabels(): Map<number, string> {
    const labels = new Map<number, string>();
    const roomCounters = new Map<number, number>();

    const roomNodes = this.waypointGraph.getAllNodes()
      .filter(n => n.type !== 'doorway' && n.type !== 'treasure')
      .sort((a, b) => a.id - b.id);

    roomNodes.forEach((node, idx) => {
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : `R${idx}`;
      labels.set(node.id, `${letter}0`);
      roomCounters.set(node.id, 1);
    });

    for (const node of this.waypointGraph.getAllNodes()) {
      if (node.type !== 'doorway') continue;
      const roomNeighbor = this.waypointGraph.getEdges(node.id)
        .map(e => this.waypointGraph.getNode(e.toId))
        .find(n => n && n.type !== 'doorway' && n.type !== 'treasure');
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

  private drawStaticOverlay(scene: Phaser.Scene): void {
    const g = this.overlayGraphics!;
    const half = this.tileSize / 2;
    const nodeLabels = this.buildNodeLabels();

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
          const px = x * this.tileSize + half;
          const py = y * this.tileSize + half;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.strokePath();
      }
    }

    for (const node of this.waypointGraph.getAllNodes()) {
      const color = WAYPOINT_COLORS[node.type] ?? 0xffffff;
      const radius = node.type === 'doorway' ? 3 : 5;
      g.fillStyle(color, 0.85);
      g.fillCircle(node.x * this.tileSize + half, node.y * this.tileSize + half, radius);

      const label = scene.add.text(
        node.x * this.tileSize + half + 5,
        node.y * this.tileSize + 1,
        nodeLabels.get(node.id) ?? String(node.id),
        { fontSize: '8px', color: '#ffffff', fontFamily: 'monospace' },
      ).setDepth(DEPTH.DEBUG).setVisible(false);
      this.overlayLabels.push(label);
    }
  }
}
