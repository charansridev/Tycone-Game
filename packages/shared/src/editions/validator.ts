import { BOARD_TILE_COUNT } from '../constants.js';
import { deriveRentTable } from '../engine/rent.js';
import { EditionSchema, type Edition } from '../schemas/edition.js';

const FORBIDDEN_TERMS = [
  'mono' + 'poly',
  'board' + 'walk',
  'cha' + 'nce',
  'community ' + 'chest',
  'rich' + 'up',
];

export interface EditionValidationResult {
  valid: boolean;
  errors: string[];
  edition?: Edition;
}

export function hydrateAndValidateEdition(raw: unknown): EditionValidationResult {
  const errors: string[] = [];
  const parsed = EditionSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }

  const data = parsed.data;
  const rawText = JSON.stringify(data).toLowerCase();
  for (const term of FORBIDDEN_TERMS) {
    if (rawText.includes(term)) {
      errors.push(`Contains forbidden term "${term}"`);
    }
  }

  // Hydrate missing rentTable on cities
  const hydratedTiles = data.tiles.map((tile) => {
    if (tile.type === 'city' && tile.price !== undefined && tile.rentTable === undefined) {
      return { ...tile, rentTable: deriveRentTable(tile.price) };
    }
    return tile;
  });

  const edition: Edition = { ...data, tiles: hydratedTiles };

  // Check indices 0..39
  if (edition.tiles.length !== BOARD_TILE_COUNT) {
    errors.push(`Expected ${BOARD_TILE_COUNT} tiles, got ${edition.tiles.length}`);
  }
  edition.tiles.forEach((tile, idx) => {
    if (tile.index !== idx) {
      errors.push(`Tile at position ${idx} has mismatched index ${tile.index}`);
    }
  });

  // Check required tile counts
  const counts = {
    start: 0,
    timeout: 0,
    holiday: 0,
    go_to_timeout: 0,
    city: 0,
    airport: 0,
    utility: 0,
    tax: 0,
    surprise: 0,
    lucky_bag: 0,
  };
  for (const t of edition.tiles) {
    counts[t.type] += 1;
  }
  if (counts.start !== 1) errors.push(`Expected 1 start tile, got ${counts.start}`);
  if (counts.timeout !== 1) errors.push(`Expected 1 timeout tile, got ${counts.timeout}`);
  if (counts.holiday !== 1) errors.push(`Expected 1 holiday tile, got ${counts.holiday}`);
  if (counts.go_to_timeout !== 1) {
    errors.push(`Expected 1 go_to_timeout tile, got ${counts.go_to_timeout}`);
  }
  if (counts.city !== 22) errors.push(`Expected 22 city tiles, got ${counts.city}`);
  if (counts.airport !== 4) errors.push(`Expected 4 airport tiles, got ${counts.airport}`);
  if (counts.utility !== 2) errors.push(`Expected 2 utility tiles, got ${counts.utility}`);
  if (counts.tax !== 2) errors.push(`Expected 2 tax tiles, got ${counts.tax}`);
  if (counts.surprise !== 3) errors.push(`Expected 3 surprise tiles, got ${counts.surprise}`);
  if (counts.lucky_bag !== 3) errors.push(`Expected 3 lucky_bag tiles, got ${counts.lucky_bag}`);

  // Check groups & city properties & monotonic price ladder
  const groupIds = new Set(edition.groups.map((g) => g.id));
  const groupPrices = new Map<string, number[]>();

  for (const tile of edition.tiles) {
    if (tile.type === 'city') {
      if (!tile.groupId || !groupIds.has(tile.groupId)) {
        errors.push(`City ${tile.name} references unknown groupId "${tile.groupId ?? ''}"`);
      } else {
        const list = groupPrices.get(tile.groupId) ?? [];
        list.push(tile.price ?? 0);
        groupPrices.set(tile.groupId, list);
      }
      if (tile.price === undefined || tile.price <= 0) {
        errors.push(`City ${tile.name} must have a positive price`);
      }
      if (!tile.rentTable) {
        errors.push(`City ${tile.name} missing rentTable`);
      } else {
        for (let i = 1; i < tile.rentTable.length; i++) {
          const prev = tile.rentTable[i - 1];
          const curr = tile.rentTable[i];
          if (prev !== undefined && curr !== undefined && curr <= prev) {
            errors.push(`City ${tile.name} rentTable is not strictly increasing at level ${i}`);
          }
        }
      }
    } else if (tile.type === 'airport' || tile.type === 'utility') {
      if (tile.price === undefined || tile.price <= 0) {
        errors.push(`${tile.type} ${tile.name} must have a positive price`);
      }
    } else if (tile.type === 'tax') {
      if (tile.taxAmount === undefined || tile.taxAmount <= 0) {
        errors.push(`Tax ${tile.name} must have a positive taxAmount`);
      }
    }
  }

  // Monotonic price ladder across groups in declaration order
  let prevMaxPrice = 0;
  for (const group of edition.groups) {
    const prices = groupPrices.get(group.id) ?? [];
    if (prices.length < 2) {
      errors.push(`Group ${group.id} must have at least 2 cities`);
      continue;
    }
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    if (minPrice < prevMaxPrice) {
      errors.push(
        `Group ${group.id} min price (${minPrice}) is lower than previous group max price (${prevMaxPrice})`,
      );
    }
    prevMaxPrice = maxPrice;
  }

  // Check 16 surprise + 16 lucky_bag cards with unique IDs
  if (edition.surpriseCards.length !== 16) {
    errors.push(`Expected 16 surpriseCards, got ${edition.surpriseCards.length}`);
  }
  if (edition.luckyBagCards.length !== 16) {
    errors.push(`Expected 16 luckyBagCards, got ${edition.luckyBagCards.length}`);
  }
  const cardIds = new Set<string>();
  for (const c of [...edition.surpriseCards, ...edition.luckyBagCards]) {
    if (cardIds.has(c.id)) {
      errors.push(`Duplicate card id "${c.id}"`);
    }
    cardIds.add(c.id);
  }

  return {
    valid: errors.length === 0,
    errors,
    edition: errors.length === 0 ? edition : undefined,
  };
}
