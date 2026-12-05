import { describe, expect, it } from 'vitest';
import { APP_NAME, BOARD_TILE_COUNT, DEFAULT_ROOM_SETTINGS } from '../index.js';

describe('shared package scaffold', () => {
  it('exports default room settings and constants', () => {
    expect(APP_NAME).toBe('Tycoon Yatra');
    expect(BOARD_TILE_COUNT).toBe(40);
    expect(DEFAULT_ROOM_SETTINGS.startingCash).toBe(1500);
    expect(DEFAULT_ROOM_SETTINGS.maxPlayers).toBe(8);
    expect(DEFAULT_ROOM_SETTINGS.editionId).toBe('world-tour');
  });
});
