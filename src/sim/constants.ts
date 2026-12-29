/** Simulation-only tuning constants (all distances in world pixels, times in ms). */

/** Player fog-of-war / visibility cone. */
export const FOG_VIEW = {
  /** Maximum distance at which a position can be seen. */
  range: 470,
  /** Full horizontal field-of-view angle in degrees (half is applied on each side). */
  coneDeg: 95,
  /** Inside this radius the player notices things in every direction. */
  closeRadius: 90,
} as const;

/** Throwable arc / fuse tuning that is not part of the item definition. */
export const GRENADE_TUNING = {
  /** Maximum distance from the player to the landing point. */
  maxThrowRange: 360,
  /** Distance used when no explicit target is passed. */
  defaultThrowRange: 200,
  /** Minimum delay between two throws. */
  cooldownMs: 800,
} as const;

/** Maximum world-time advanced per internal simulation substep. */
export const SIM_SUBSTEP_MS = 25;

/** Extraction leaves the zone only once the player is this far past the radius. */
export const EXTRACT_LEAVE_GRACE_PX = 12;

/** Upper bound on queued events before the oldest are dropped (un-drained UI). */
export const MAX_EVENT_QUEUE = 1_000;

/** Lockpick / keycard interaction tuning (design maps-encounters §5). */
export const LOCK_TUNING = {
  /** Default lockpick channel duration when a LockSpec omits channelMs. */
  defaultChannelMs: 2_400,
  /** Default noise radius of a completed lockpick attempt. */
  defaultNoiseRadius: 220,
  /** Item id consumed on a completed lockpick attempt. */
  lockpickItemId: 'lockpick',
} as const;
