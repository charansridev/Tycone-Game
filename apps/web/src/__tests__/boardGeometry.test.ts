import { describe, expect, it } from 'vitest';
import { getTileGridMeta, getTokenSlotOffsetPct } from '../lib/boardGeometry';

describe('boardGeometry', () => {
  it('places all 4 corners at exact 1.5fr corner centers', () => {
    expect(getTileGridMeta(0)).toMatchObject({
      row: 11,
      col: 11,
      edge: 'corner',
      xPct: 93.75,
      yPct: 93.75,
    });
    expect(getTileGridMeta(10)).toMatchObject({
      row: 11,
      col: 1,
      edge: 'corner',
      xPct: 6.25,
      yPct: 93.75,
    });
    expect(getTileGridMeta(20)).toMatchObject({
      row: 1,
      col: 1,
      edge: 'corner',
      xPct: 6.25,
      yPct: 6.25,
    });
    expect(getTileGridMeta(30)).toMatchObject({
      row: 1,
      col: 11,
      edge: 'corner',
      xPct: 93.75,
      yPct: 6.25,
    });
  });

  it('assigns clockwise edges and unique coordinates to all 40 tiles', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const meta = getTileGridMeta(i);
      seen.add(`${meta.row},${meta.col}`);
      expect(meta.xPct).toBeGreaterThan(0);
      expect(meta.xPct).toBeLessThan(100);
      expect(meta.yPct).toBeGreaterThan(0);
      expect(meta.yPct).toBeLessThan(100);
    }
    expect(seen.size).toBe(40);
    expect(getTileGridMeta(5).edge).toBe('bottom');
    expect(getTileGridMeta(15).edge).toBe('left');
    expect(getTileGridMeta(25).edge).toBe('top');
    expect(getTileGridMeta(35).edge).toBe('right');
  });

  it('returns zero offset for a single token and distinct offsets for stacked tokens', () => {
    expect(getTokenSlotOffsetPct(0, 1, 'bottom')).toEqual({ dxPct: 0, dyPct: 0 });
    const a = getTokenSlotOffsetPct(0, 2, 'bottom');
    const b = getTokenSlotOffsetPct(1, 2, 'bottom');
    expect(a.dxPct).toBe(-b.dxPct);
    expect(a.dxPct).not.toBe(0);

    const c0 = getTokenSlotOffsetPct(0, 4, 'corner');
    const c1 = getTokenSlotOffsetPct(1, 4, 'corner');
    expect(c0).not.toEqual(c1);
  });
});
