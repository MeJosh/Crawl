/**
 * Shared render-depth constants.
 *
 * All game objects in a Phaser scene share one depth-sorted display list,
 * including scroll-factor-0 HUD elements. Assigning depths from this file
 * keeps layer ordering consistent across DungeonScene, DarknessLayer, and
 * DebugOverlay.
 */
export const DEPTH = {
  MAP:      0,   // tile graphics
  OBJECTS:  1,   // treasure, player, other entities
  DEBUG:   15,   // debug overlays — visible above darkness
  DARKNESS: 10,  // darkness / fog-of-war RT
  UI:       20,  // HUD text, always on top
} as const;
