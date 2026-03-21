import { RNG } from '@/utils/rng';
import { TileType } from './TileTypes';

export interface MapConfig {
  width: number;   // tiles
  height: number;  // tiles
  minSplitSize: number; // minimum node dimension before stopping splits
}

export const DEFAULT_MAP_CONFIG: MapConfig = {
  width: 40,
  height: 30,
  minSplitSize: 10,
};

export interface Room {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface BSPNode {
  x: number;
  y: number;
  width: number;
  height: number;
  left?: BSPNode;
  right?: BSPNode;
  room?: Room;
}

export interface GeneratedMap {
  grid: TileType[][];
  entrance: { x: number; y: number };
  exit: { x: number; y: number };
  entranceRoomIdx: number;
  exitRoomIdx: number;
  rooms: Room[];
  roomConnections: [number, number][]; // pairs of room indices connected by corridors
  width: number;
  height: number;
}

export class MapGenerator {
  private rng: RNG;
  private config: MapConfig;

  constructor(seed: string, config: MapConfig = DEFAULT_MAP_CONFIG) {
    this.rng = RNG.fromString(seed);
    this.config = config;
  }

  generate(): GeneratedMap {
    const { width, height } = this.config;

    // Initialize all walls
    const grid: TileType[][] = Array.from({ length: height }, () =>
      Array(width).fill(TileType.Wall)
    );

    // Build BSP tree
    const root = this.buildBSP({ x: 0, y: 0, width, height });

    // Carve rooms into grid
    this.carveRooms(root, grid);

    // Connect rooms with corridors (bottom-up)
    this.connectRooms(root, grid);

    // Collect leaf rooms, shuffle, then record connections with post-shuffle indices.
    // shuffleArray must run first — collectConnections uses rooms.indexOf() and the
    // resulting indices must match the WaypointGraph node IDs (which are post-shuffle).
    const rooms = this.collectRooms(root);
    this.shuffleArray(rooms);
    const roomConnections = this.collectConnections(root, rooms);

    const entranceRoom = rooms[0];
    const exitRoom = rooms[rooms.length - 1];

    const entrance = {
      x: Math.floor(entranceRoom.x + entranceRoom.width / 2),
      y: Math.floor(entranceRoom.y + entranceRoom.height / 2),
    };
    const exit = {
      x: Math.floor(exitRoom.x + exitRoom.width / 2),
      y: Math.floor(exitRoom.y + exitRoom.height / 2),
    };

    grid[entrance.y][entrance.x] = TileType.Entrance;
    grid[exit.y][exit.x] = TileType.Exit;

    const entranceRoomIdx = rooms.indexOf(entranceRoom);
    const exitRoomIdx = rooms.indexOf(exitRoom);

    return { grid, entrance, exit, entranceRoomIdx, exitRoomIdx, rooms, roomConnections, width, height };
  }

  private buildBSP(node: BSPNode): BSPNode {
    const { minSplitSize } = this.config;
    const canSplitH = node.height >= minSplitSize * 2;
    const canSplitV = node.width >= minSplitSize * 2;

    if (!canSplitH && !canSplitV) return node;

    // Choose split direction
    let splitHorizontal: boolean;
    if (canSplitH && canSplitV) {
      splitHorizontal = this.rng.next() < 0.5;
    } else {
      splitHorizontal = canSplitH;
    }

    if (splitHorizontal) {
      const splitY = this.rng.nextInt(
        node.y + minSplitSize,
        node.y + node.height - minSplitSize
      );
      node.left = this.buildBSP({ x: node.x, y: node.y, width: node.width, height: splitY - node.y });
      node.right = this.buildBSP({ x: node.x, y: splitY, width: node.width, height: node.height - (splitY - node.y) });
    } else {
      const splitX = this.rng.nextInt(
        node.x + minSplitSize,
        node.x + node.width - minSplitSize
      );
      node.left = this.buildBSP({ x: node.x, y: node.y, width: splitX - node.x, height: node.height });
      node.right = this.buildBSP({ x: splitX, y: node.y, width: node.width - (splitX - node.x), height: node.height });
    }

    return node;
  }

  private carveRooms(node: BSPNode, grid: TileType[][]): Room {
    if (!node.left && !node.right) {
      // Leaf: carve a room within this space (with 1 tile border minimum)
      const padding = 1;
      const maxW = node.width - padding * 2;
      const maxH = node.height - padding * 2;
      const minSize = 4;

      const roomW = this.rng.nextInt(Math.min(minSize, maxW), maxW);
      const roomH = this.rng.nextInt(Math.min(minSize, maxH), maxH);
      const roomX = node.x + padding + this.rng.nextInt(0, maxW - roomW);
      const roomY = node.y + padding + this.rng.nextInt(0, maxH - roomH);

      const room: Room = { x: roomX, y: roomY, width: roomW, height: roomH };
      node.room = room;

      for (let y = roomY; y < roomY + roomH; y++) {
        for (let x = roomX; x < roomX + roomW; x++) {
          grid[y][x] = TileType.Floor;
        }
      }

      return room;
    }

    const leftRoom = node.left ? this.carveRooms(node.left, grid) : undefined;
    const rightRoom = node.right ? this.carveRooms(node.right, grid) : undefined;
    // Return the left room as representative for parent connection
    return leftRoom ?? rightRoom!;
  }

  private connectRooms(node: BSPNode, grid: TileType[][]): void {
    if (!node.left || !node.right) return;

    // Recurse first
    this.connectRooms(node.left, grid);
    this.connectRooms(node.right, grid);

    // Find a room center from each subtree
    const leftCenter = this.getRoomCenter(node.left);
    const rightCenter = this.getRoomCenter(node.right);

    if (!leftCenter || !rightCenter) return;

    // L-shaped corridor: horizontal then vertical, or vice versa
    if (this.rng.next() < 0.5) {
      this.carveHCorridor(grid, leftCenter.x, rightCenter.x, leftCenter.y);
      this.carveVCorridor(grid, leftCenter.y, rightCenter.y, rightCenter.x);
    } else {
      this.carveVCorridor(grid, leftCenter.y, rightCenter.y, leftCenter.x);
      this.carveHCorridor(grid, leftCenter.x, rightCenter.x, rightCenter.y);
    }
  }

  private getRoomCenter(node: BSPNode): { x: number; y: number } | null {
    if (node.room) {
      return {
        x: Math.floor(node.room.x + node.room.width / 2),
        y: Math.floor(node.room.y + node.room.height / 2),
      };
    }
    if (node.left) return this.getRoomCenter(node.left);
    if (node.right) return this.getRoomCenter(node.right);
    return null;
  }

  private carveHCorridor(grid: TileType[][], x1: number, x2: number, y: number): void {
    const { width, height } = this.config;
    const minX = Math.max(0, Math.min(x1, x2));
    const maxX = Math.min(width - 1, Math.max(x1, x2));
    for (let x = minX; x <= maxX; x++) {
      if (y >= 0 && y < height && grid[y][x] === TileType.Wall) {
        grid[y][x] = TileType.Floor;
      }
    }
  }

  private carveVCorridor(grid: TileType[][], y1: number, y2: number, x: number): void {
    const { width, height } = this.config;
    const minY = Math.max(0, Math.min(y1, y2));
    const maxY = Math.min(height - 1, Math.max(y1, y2));
    for (let y = minY; y <= maxY; y++) {
      if (x >= 0 && x < width && grid[y][x] === TileType.Wall) {
        grid[y][x] = TileType.Floor;
      }
    }
  }

  private getRepresentativeRoom(node: BSPNode): Room | null {
    if (node.room) return node.room;
    if (node.left) {
      const r = this.getRepresentativeRoom(node.left);
      if (r) return r;
    }
    if (node.right) {
      const r = this.getRepresentativeRoom(node.right);
      if (r) return r;
    }
    return null;
  }

  private collectConnections(node: BSPNode, rooms: Room[]): [number, number][] {
    if (!node.left || !node.right) return [];
    const connections: [number, number][] = [];
    connections.push(...this.collectConnections(node.left, rooms));
    connections.push(...this.collectConnections(node.right, rooms));
    const leftRoom = this.getRepresentativeRoom(node.left);
    const rightRoom = this.getRepresentativeRoom(node.right);
    if (leftRoom && rightRoom) {
      const leftIdx = rooms.indexOf(leftRoom);
      const rightIdx = rooms.indexOf(rightRoom);
      if (leftIdx !== -1 && rightIdx !== -1) {
        connections.push([leftIdx, rightIdx]);
      }
    }
    return connections;
  }

  private collectRooms(node: BSPNode): Room[] {
    if (node.room) return [node.room];
    const rooms: Room[] = [];
    if (node.left) rooms.push(...this.collectRooms(node.left));
    if (node.right) rooms.push(...this.collectRooms(node.right));
    return rooms;
  }

  private shuffleArray<T>(arr: T[]): void {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.rng.nextInt(0, i);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }
}
