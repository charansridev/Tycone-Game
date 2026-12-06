export type BoardEdge = 'corner' | 'bottom' | 'left' | 'top' | 'right';

export interface TileGridMeta {
  row: number; // 1..11
  col: number; // 1..11
  edge: BoardEdge;
  /** Center X coordinate in percent (0..100) of the 1.5fr / 9x1fr / 1.5fr board grid */
  xPct: number;
  /** Center Y coordinate in percent (0..100) of the 1.5fr / 9x1fr / 1.5fr board grid */
  yPct: number;
}

/**
 * The board grid uses `1.5fr repeat(9, 1fr) 1.5fr` along both axes,
 * giving 12 total proportional track units per side.
 */
export const BOARD_TRACK_TEMPLATE = '1.5fr repeat(9, 1fr) 1.5fr';
const TOTAL_TRACK_UNITS = 12;

function trackCenterPct(trackIndex1Based: number): number {
  if (trackIndex1Based === 1) {
    return (0.75 / TOTAL_TRACK_UNITS) * 100;
  }
  if (trackIndex1Based === 11) {
    return (11.25 / TOTAL_TRACK_UNITS) * 100;
  }
  // Track 2 starts at 1.5 and has width 1 -> center at 2.0, ..., track 10 -> center at 10.0
  return (trackIndex1Based / TOTAL_TRACK_UNITS) * 100;
}

export function getTileGridMeta(index: number): TileGridMeta {
  const normalized = ((index % 40) + 40) % 40;
  let row: number;
  let col: number;
  let edge: BoardEdge;

  if (normalized === 0) {
    row = 11;
    col = 11;
    edge = 'corner';
  } else if (normalized >= 1 && normalized <= 9) {
    row = 11;
    col = 11 - normalized;
    edge = 'bottom';
  } else if (normalized === 10) {
    row = 11;
    col = 1;
    edge = 'corner';
  } else if (normalized >= 11 && normalized <= 19) {
    row = 11 - (normalized - 10);
    col = 1;
    edge = 'left';
  } else if (normalized === 20) {
    row = 1;
    col = 1;
    edge = 'corner';
  } else if (normalized >= 21 && normalized <= 29) {
    row = 1;
    col = 1 + (normalized - 20);
    edge = 'top';
  } else if (normalized === 30) {
    row = 1;
    col = 11;
    edge = 'corner';
  } else {
    row = 1 + (normalized - 30);
    col = 11;
    edge = 'right';
  }

  return {
    row,
    col,
    edge,
    xPct: trackCenterPct(col),
    yPct: trackCenterPct(row),
  };
}

/**
 * Deterministic sub-tile offsets (in % of board width/height) so multiple
 * tokens on the same tile sit neatly without covering one another.
 */
export function getTokenSlotOffsetPct(
  slotIndex: number,
  totalOnTile: number,
  edge: BoardEdge,
): { dxPct: number; dyPct: number } {
  if (totalOnTile <= 1) {
    return { dxPct: 0, dyPct: 0 };
  }

  const spread = edge === 'corner' ? 2.4 : 1.7;

  if (totalOnTile === 2) {
    const sign = slotIndex === 0 ? -1 : 1;
    if (edge === 'left' || edge === 'right') {
      return { dxPct: 0, dyPct: sign * spread };
    }
    return { dxPct: sign * spread, dyPct: 0 };
  }

  const angle = (slotIndex / totalOnTile) * Math.PI * 2 - Math.PI / 2;
  const radius = edge === 'corner' ? 2.8 : 2.1;
  return {
    dxPct: Math.cos(angle) * radius,
    dyPct: Math.sin(angle) * radius,
  };
}
