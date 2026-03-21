/**
 * Navigation scoring constants.
 *
 * The adventurer picks its next target using:
 *   score = value / (distance * DISTANCE_PENALTY)
 *
 * Higher DISTANCE_PENALTY makes the agent favour nearby targets more aggressively.
 * Higher node values make those node types more attractive relative to distance.
 */
export const WAYPOINT_VALUES: Readonly<Record<string, number>> = {
  entrance: 0,   // already visited at spawn; never re-targeted
  exit:     0,   // reached via a dedicated exit-path, not scored
  room:     10,  // reward for exploring a new room center
  treasure: 100, // reward for collecting a treasure pile
  doorway:  0,   // doorways are traversed but never directly targeted
};

/** Multiplier on distance in the scoring denominator. */
export const DISTANCE_PENALTY = 1.0;

/** Minimum effective distance used in scoring to avoid division by zero. */
export const MIN_SCORE_DISTANCE = 0.1;

// ── Treasure generation (per room) ───────────────────────────────────────────

/** Minimum number of treasure piles placed in each room. */
export const TREASURE_MIN_PER_ROOM = 1;

/** Maximum number of treasure piles placed in each room. */
export const TREASURE_MAX_PER_ROOM = 3;

/** Minimum gold value of a single treasure pile. */
export const TREASURE_MIN_VALUE = 10;

/** Maximum gold value of a single treasure pile. */
export const TREASURE_MAX_VALUE = 50;
