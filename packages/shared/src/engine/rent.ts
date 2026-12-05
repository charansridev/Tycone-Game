import type { BoardTile, RentTable } from '../schemas/edition.js';
import type { RoomSettings } from '../schemas/settings.js';
import type { PlayerState, PropertyOwnership } from '../types/game.js';

function roundNice(value: number): number {
  if (value >= 1000) return Math.round(value / 50) * 50;
  if (value >= 200) return Math.round(value / 10) * 10;
  if (value >= 50) return Math.round(value / 5) * 5;
  return Math.max(2, Math.round(value));
}

/**
 * Generates a strictly increasing 6-level rent table [base, h1, h2, h3, h4, palace]
 * from a city's purchase price.
 */
export function deriveRentTable(price: number): RentTable {
  const base = Math.max(2, Math.round(price * 0.075));
  const h1 = Math.max(base + 1, roundNice(base * 5));
  const h2 = Math.max(h1 + 1, roundNice(base * 15));
  const h3 = Math.max(h2 + 1, roundNice(base * 45));
  const h4 = Math.max(h3 + 1, roundNice(base * 65));
  const palace = Math.max(h4 + 1, roundNice(base * 80));
  return [base, h1, h2, h3, h4, palace];
}

export function getHouseCostForTier(tier: number): number {
  if (tier <= 2) return 50;
  if (tier <= 4) return 100;
  if (tier <= 6) return 150;
  return 200;
}

export function getGroupTileIndices(tiles: readonly BoardTile[], groupId: string): number[] {
  return tiles.filter((t) => t.type === 'city' && t.groupId === groupId).map((t) => t.index);
}

/**
 * Mortgaged properties still count toward full-set ownership per classic rules.
 */
export function ownsFullSet(
  ownership: Readonly<Record<number, PropertyOwnership>>,
  tiles: readonly BoardTile[],
  ownerId: string,
  groupId: string,
): boolean {
  const groupIndices = getGroupTileIndices(tiles, groupId);
  if (groupIndices.length === 0) return false;
  return groupIndices.every((idx) => ownership[idx]?.ownerId === ownerId);
}

export function countOwnedByType(
  ownership: Readonly<Record<number, PropertyOwnership>>,
  tiles: readonly BoardTile[],
  ownerId: string,
  tileType: 'airport' | 'utility',
): number {
  let count = 0;
  for (const tile of tiles) {
    if (tile.type === tileType && ownership[tile.index]?.ownerId === ownerId) {
      count += 1;
    }
  }
  return count;
}

export function calculateRent(params: {
  tile: BoardTile;
  tiles: readonly BoardTile[];
  ownership: Readonly<Record<number, PropertyOwnership>>;
  owner: PlayerState;
  settings: RoomSettings;
  diceTotal: number;
}): number {
  const { tile, tiles, ownership, owner, settings, diceTotal } = params;
  const prop = ownership[tile.index];
  if (!prop || prop.ownerId !== owner.id) return 0;
  if (prop.mortgaged) return 0;
  if (settings.noRentInTimeout && owner.inTimeout) return 0;

  if (tile.type === 'city') {
    const table = tile.rentTable ?? deriveRentTable(tile.price ?? 100);
    if (prop.hasPalace) return table[5];
    if (prop.houses > 0) return table[prop.houses] ?? table[0];
    if (
      settings.doubleRentOnFullSet &&
      tile.groupId !== undefined &&
      ownsFullSet(ownership, tiles, owner.id, tile.groupId)
    ) {
      return table[0] * 2;
    }
    return table[0];
  }

  if (tile.type === 'airport') {
    const count = countOwnedByType(ownership, tiles, owner.id, 'airport');
    const airportRents = [0, 25, 50, 100, 200];
    return airportRents[Math.min(count, 4)] ?? 200;
  }

  if (tile.type === 'utility') {
    const count = countOwnedByType(ownership, tiles, owner.id, 'utility');
    return count >= 2 ? diceTotal * 10 : diceTotal * 4;
  }

  return 0;
}
