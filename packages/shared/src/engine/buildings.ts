import {
  BUILDING_SELL_REFUND_RATE,
  MAX_HOUSES_PER_CITY,
  MORTGAGE_INTEREST_RATE,
} from '../constants.js';
import { EngineError, type GameEvent, type GameState } from '../types/game.js';
import {
  assertActivePlayer,
  assertCurrentPlayer,
  getGroup,
  getTile,
  hasBuildingsInGroup,
  hasMortgageInGroup,
} from './helpers.js';
import { getGroupTileIndices, ownsFullSet } from './rent.js';

function assertCanManageAssets(state: GameState, playerId: string): void {
  if (state.phase === 'GAME_OVER' || state.phase === 'AUCTION') {
    throw new EngineError('INVALID_PHASE', 'Cannot manage properties right now.');
  }
  if (state.phase === 'AWAIT_DEBT_RESOLUTION') {
    const debtorId = state.pendingDebt?.debtorId;
    if (playerId !== debtorId) {
      throw new EngineError('NOT_DEBTOR', 'Only the player resolving debt can act right now.');
    }
    assertActivePlayer(state, playerId);
    return;
  }
  assertCurrentPlayer(state, playerId);
}

export function handleBuildBuilding(
  state: GameState,
  playerId: string,
  tileIndex: number,
  events: GameEvent[],
): void {
  if (state.phase === 'AWAIT_DEBT_RESOLUTION') {
    throw new EngineError('DEBT_PENDING', 'Settle your debt before building.');
  }
  const player = assertCurrentPlayer(state, playerId);
  if (state.phase !== 'AWAIT_ROLL' && state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError(
      'INVALID_PHASE',
      'You can only build before rolling or before ending turn.',
    );
  }

  const tile = getTile(state, tileIndex);
  if (tile.type !== 'city' || tile.groupId === undefined) {
    throw new EngineError('NOT_A_CITY', 'Buildings can only be placed on cities.');
  }

  const prop = state.ownership[tileIndex];
  if (!prop || prop.ownerId !== playerId) {
    throw new EngineError('NOT_OWNER', `You do not own ${tile.name}.`);
  }

  const group = getGroup(state, tile.groupId);
  if (!ownsFullSet(state.ownership, state.edition.tiles, playerId, group.id)) {
    throw new EngineError('INCOMPLETE_SET', `You need to own all of ${group.name} to build here.`);
  }

  if (hasMortgageInGroup(state, group.id)) {
    throw new EngineError(
      'GROUP_MORTGAGED',
      `Unmortgage all properties in ${group.name} before building.`,
    );
  }

  if (prop.hasPalace) {
    throw new EngineError('MAX_BUILDINGS', `${tile.name} already has a Grand Palace.`);
  }

  const groupIndices = getGroupTileIndices(state.edition.tiles, group.id);
  const currentLevel = prop.houses;

  if (state.settings.evenBuild) {
    const levels = groupIndices.map((idx) => {
      const p = state.ownership[idx];
      return p?.hasPalace ? 5 : (p?.houses ?? 0);
    });
    const minLevel = Math.min(...levels);
    if (currentLevel > minLevel) {
      throw new EngineError(
        'EVEN_BUILD_REQUIRED',
        `Even-build rule: build on other cities in ${group.name} first.`,
      );
    }
  }

  if (player.cash < group.houseCost) {
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `You need ${state.edition.currencySymbol}${group.houseCost} to build in ${group.name}.`,
    );
  }

  if (currentLevel < MAX_HOUSES_PER_CITY) {
    if (state.settings.limitedBuildings && state.bank.homestays < 1) {
      throw new EngineError('NO_HOMESTAYS_LEFT', 'The bank has no Homestays remaining.');
    }
    if (state.settings.limitedBuildings) {
      state.bank.homestays -= 1;
    }
    prop.houses += 1;
  } else {
    if (state.settings.limitedBuildings && state.bank.palaces < 1) {
      throw new EngineError('NO_PALACES_LEFT', 'The bank has no Grand Palaces remaining.');
    }
    if (state.settings.limitedBuildings) {
      state.bank.palaces -= 1;
      state.bank.homestays += MAX_HOUSES_PER_CITY;
    }
    prop.houses = 0;
    prop.hasPalace = true;
  }

  player.cash -= group.houseCost;
  events.push({
    type: 'BUILDING_CHANGED',
    playerId,
    tileIndex,
    houses: prop.houses,
    hasPalace: prop.hasPalace,
    deltaCost: group.houseCost,
  });
}

export function handleSellBuilding(
  state: GameState,
  playerId: string,
  tileIndex: number,
  events: GameEvent[],
): void {
  assertCanManageAssets(state, playerId);
  if (state.phase === 'AWAIT_BUY_DECISION') {
    throw new EngineError('INVALID_PHASE', 'Finish the purchase decision first.');
  }

  const player = state.players[playerId];
  if (!player) throw new EngineError('INVALID_PLAYER', 'Player not found.');

  const tile = getTile(state, tileIndex);
  if (tile.type !== 'city' || tile.groupId === undefined) {
    throw new EngineError('NOT_A_CITY', 'Only cities have buildings.');
  }

  const prop = state.ownership[tileIndex];
  if (!prop || prop.ownerId !== playerId) {
    throw new EngineError('NOT_OWNER', `You do not own ${tile.name}.`);
  }
  if (!prop.hasPalace && prop.houses === 0) {
    throw new EngineError('NO_BUILDINGS', `${tile.name} has no buildings to sell.`);
  }

  const group = getGroup(state, tile.groupId);
  const groupIndices = getGroupTileIndices(state.edition.tiles, group.id);
  const currentLevel = prop.hasPalace ? 5 : prop.houses;

  if (state.settings.evenBuild) {
    const levels = groupIndices.map((idx) => {
      const p = state.ownership[idx];
      return p?.hasPalace ? 5 : (p?.houses ?? 0);
    });
    const maxLevel = Math.max(...levels);
    if (currentLevel < maxLevel) {
      throw new EngineError(
        'EVEN_SELL_REQUIRED',
        `Even-build rule: sell buildings from more-developed cities in ${group.name} first.`,
      );
    }
  }

  if (prop.hasPalace) {
    if (state.settings.limitedBuildings && state.bank.homestays < MAX_HOUSES_PER_CITY) {
      throw new EngineError(
        'NO_HOMESTAYS_TO_DOWNGRADE',
        'Bank needs 4 Homestays to downgrade a Grand Palace.',
      );
    }
    if (state.settings.limitedBuildings) {
      state.bank.homestays -= MAX_HOUSES_PER_CITY;
      state.bank.palaces += 1;
    }
    prop.hasPalace = false;
    prop.houses = MAX_HOUSES_PER_CITY;
  } else {
    prop.houses -= 1;
    if (state.settings.limitedBuildings) {
      state.bank.homestays += 1;
    }
  }

  const refund = Math.floor(group.houseCost * BUILDING_SELL_REFUND_RATE);
  player.cash += refund;
  events.push({
    type: 'BUILDING_CHANGED',
    playerId,
    tileIndex,
    houses: prop.houses,
    hasPalace: prop.hasPalace,
    deltaCost: -refund,
  });
}

export function handleMortgageProperty(
  state: GameState,
  playerId: string,
  tileIndex: number,
  events: GameEvent[],
): void {
  if (!state.settings.mortgageAllowed) {
    throw new EngineError('MORTGAGE_DISABLED', 'Mortgaging is disabled in room settings.');
  }
  assertCanManageAssets(state, playerId);
  if (state.phase === 'AWAIT_BUY_DECISION') {
    throw new EngineError('INVALID_PHASE', 'Finish the purchase decision first.');
  }

  const player = state.players[playerId];
  if (!player) throw new EngineError('INVALID_PLAYER', 'Player not found.');

  const tile = getTile(state, tileIndex);
  if (tile.price === undefined) {
    throw new EngineError('NOT_MORTGAGEABLE', `${tile.name} cannot be mortgaged.`);
  }

  const prop = state.ownership[tileIndex];
  if (!prop || prop.ownerId !== playerId) {
    throw new EngineError('NOT_OWNER', `You do not own ${tile.name}.`);
  }
  if (prop.mortgaged) {
    throw new EngineError('ALREADY_MORTGAGED', `${tile.name} is already mortgaged.`);
  }

  if (
    tile.type === 'city' &&
    tile.groupId !== undefined &&
    hasBuildingsInGroup(state, tile.groupId)
  ) {
    const group = getGroup(state, tile.groupId);
    throw new EngineError(
      'BUILDINGS_IN_GROUP',
      `Sell all buildings in ${group.name} before mortgaging ${tile.name}.`,
    );
  }

  const mortgageValue = Math.floor(tile.price * 0.5);
  prop.mortgaged = true;
  player.cash += mortgageValue;
  events.push({
    type: 'MORTGAGE_CHANGED',
    playerId,
    tileIndex,
    mortgaged: true,
    amount: mortgageValue,
  });
}

export function handleUnmortgageProperty(
  state: GameState,
  playerId: string,
  tileIndex: number,
  events: GameEvent[],
): void {
  if (!state.settings.mortgageAllowed) {
    throw new EngineError('MORTGAGE_DISABLED', 'Mortgaging is disabled in room settings.');
  }
  if (state.phase === 'AWAIT_DEBT_RESOLUTION') {
    throw new EngineError('DEBT_PENDING', 'Settle your debt before unmortgaging.');
  }
  const player = assertCurrentPlayer(state, playerId);
  if (state.phase !== 'AWAIT_ROLL' && state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError('INVALID_PHASE', 'Cannot unmortgage right now.');
  }

  const tile = getTile(state, tileIndex);
  if (tile.price === undefined) {
    throw new EngineError('NOT_MORTGAGEABLE', `${tile.name} cannot be unmortgaged.`);
  }

  const prop = state.ownership[tileIndex];
  if (!prop || prop.ownerId !== playerId) {
    throw new EngineError('NOT_OWNER', `You do not own ${tile.name}.`);
  }
  if (!prop.mortgaged) {
    throw new EngineError('NOT_MORTGAGED', `${tile.name} is not mortgaged.`);
  }

  const mortgageValue = Math.floor(tile.price * 0.5);
  const unmortgageCost = mortgageValue + Math.ceil(mortgageValue * MORTGAGE_INTEREST_RATE);
  if (player.cash < unmortgageCost) {
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `You need ${state.edition.currencySymbol}${unmortgageCost} to unmortgage ${tile.name}.`,
    );
  }

  player.cash -= unmortgageCost;
  prop.mortgaged = false;
  events.push({
    type: 'MORTGAGE_CHANGED',
    playerId,
    tileIndex,
    mortgaged: false,
    amount: unmortgageCost,
  });
}
