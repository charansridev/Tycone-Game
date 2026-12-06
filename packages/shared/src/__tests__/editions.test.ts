import { describe, expect, it } from 'vitest';
import {
  BUILTIN_EDITIONS,
  DEFAULT_ROOM_SETTINGS,
  calculateRent,
  createInitialGameState,
  getEditionById,
  hydrateAndValidateEdition,
} from '../index.js';

describe('editions catalog and validator', () => {
  it('validates the 2 built-in editions (India and World Tour) with strictly increasing rent tables', () => {
    expect(BUILTIN_EDITIONS.map((e) => e.id).sort()).toEqual(['india', 'world-tour']);

    for (const ed of BUILTIN_EDITIONS) {
      const check = hydrateAndValidateEdition(ed);
      expect(check.valid).toBe(true);
      expect(check.errors).toEqual([]);

      for (const tile of ed.tiles) {
        if (tile.type === 'city') {
          expect(tile.rentTable).toBeDefined();
          const table = tile.rentTable;
          if (table) {
            for (let i = 1; i < table.length; i++) {
              expect(table[i]).toBeGreaterThan(table[i - 1] ?? 0);
            }
          }
        }
      }
    }
  });

  it('includes India in both India Edition and World Tour', () => {
    const india = getEditionById('india');
    const worldTour = getEditionById('world-tour');
    expect(india?.currencySymbol).toBe('₹');
    expect(worldTour?.groups.some((g) => g.id === 'india')).toBe(true);

    const state = createInitialGameState({
      gameId: 'india-check',
      seed: 12,
      players: [
        { id: 'p1', name: 'Asha' },
        { id: 'p2', name: 'Vikram' },
      ],
      settings: { editionId: 'india', randomizePlayerOrder: false },
    });

    const shillong = state.edition.tiles[1];
    const owner = state.players.p1;
    expect(shillong?.name).toBe('Shillong');
    if (!shillong || !owner) return;

    const singleRent = calculateRent({
      tile: shillong,
      tiles: state.edition.tiles,
      ownership: { 1: { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false } },
      owner,
      settings: DEFAULT_ROOM_SETTINGS,
      diceTotal: 5,
    });

    const fullSetRent = calculateRent({
      tile: shillong,
      tiles: state.edition.tiles,
      ownership: {
        1: { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false },
        3: { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false },
      },
      owner,
      settings: DEFAULT_ROOM_SETTINGS,
      diceTotal: 5,
    });

    expect(fullSetRent).toBe(singleRent * 2);
  });
});
