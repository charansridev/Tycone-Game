/** Shared animation timings so the board, dice, and event timeline stay in sync. */
export const DICE_ROLL_MS = 950;
export const TOKEN_STEP_MS = 300;
export const TOKEN_TELEPORT_MS = 900;
/** If queued animations fall further behind live state than this, skip ahead. */
export const MAX_ANIMATION_LAG_MS = 8000;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
