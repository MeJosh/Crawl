export enum TileType {
  Wall = 0,
  Floor = 1,
  Entrance = 2,
  Exit = 3,
  Gold = 4, // reserved for Phase 4
}

export function isWalkable(tile: TileType): boolean {
  return tile !== TileType.Wall;
}

export const TILE_COLORS: Record<TileType, number> = {
  [TileType.Wall]:     0x2a2a3a,
  [TileType.Floor]:    0x4a4a5a,
  [TileType.Entrance]: 0x40a040,
  [TileType.Exit]:     0xa04040,
  [TileType.Gold]:     0xe0c040,
};
