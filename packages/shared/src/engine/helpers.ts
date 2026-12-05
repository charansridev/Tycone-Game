import { BOARD_TILE_COUNT } from '../constants.js';
import type { BoardTile, ColorGroup } from '../schemas/edition.js';
import { EngineError, type GameEvent, type GameState, type PlayerState } from '../types/game.js';

export function getCurrentPlayerId(state: GameState): string {
  const id = state.turnOrder[state.turnIndex];
  if (!id) {
    throw new EngineError('INVALID_TURN_INDEX', 'No active player at current turn index.');
  }
  return id;
}

export function getTile(state: GameState, tileIndex: number): BoardTile {
  const tile = state.edition.tiles[tileIndex];
  if (!tile) {
    throw new EngineError('INVALID_TILE', `Tile ${tileIndex} does not exist.`);
  }
  return tile;
}

export function getGroup(state: GameState, groupId: string): ColorGroup {
  const group = state.edition.groups.find((g) => g.id === groupId);
  if (!group) {
    throw new EngineError('INVALID_GROUP', `Country group ${groupId} does not exist.`);
  }
  return group;
}

export function getActivePlayerIds(state: GameState): string[] {
  return state.turnOrder.filter((id) => {
    const p = state.players[id];
    return p !== undefined && !p.bankrupt;
  });
}

export function hasBuildingsInGroup(state: GameState, groupId: string): boolean {
  for (const tile of state.edition.tiles) {
    if (tile.type === 'city' && tile.groupId === groupId) {
      const prop = state.ownership[tile.index];
      if (prop && (prop.houses > 0 || prop.hasPalace)) {
        return true;
      }
    }
  }
  return false;
}

export function hasMortgageInGroup(state: GameState, groupId: string): boolean {
  for (const tile of state.edition.tiles) {
    if (tile.type === 'city' && tile.groupId === groupId) {
      const prop = state.ownership[tile.index];
      if (prop?.mortgaged) {
        return true;
      }
    }
  }
  return false;
}

export function calculateNetWorth(state: GameState, playerId: string): number {
  const player = state.players[playerId];
  if (!player || player.bankrupt) return 0;
  let total = player.cash;
  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    if (prop.ownerId !== playerId) continue;
    const idx = Number(idxStr);
    const tile = state.edition.tiles[idx];
    if (!tile) continue;
    const listPrice = tile.price ?? 0;
    total += prop.mortgaged ? Math.floor(listPrice / 2) : listPrice;
    if (tile.type === 'city' && tile.groupId !== undefined) {
      const group = state.edition.groups.find((g) => g.id === tile.groupId);
      const houseCost = group?.houseCost ?? 0;
      const buildingCount = prop.hasPalace ? 5 : prop.houses;
      total += buildingCount * houseCost;
    }
  }
  return total;
}

export function cloneState(state: GameState): GameState {
  const players: Record<string, PlayerState> = {};
  for (const [id, p] of Object.entries(state.players)) {
    players[id] = {
      ...p,
      stats: {
        ...p.stats,
        netWorthHistory: [...p.stats.netWorthHistory],
      },
    };
  }
  const ownership: GameState['ownership'] = {};
  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    ownership[Number(idxStr)] = { ...prop };
  }
  const pendingTrades: GameState['pendingTrades'] = {};
  for (const [tid, trade] of Object.entries(state.pendingTrades)) {
    pendingTrades[tid] = {
      ...trade,
      offer: { ...trade.offer, propertyIndices: [...trade.offer.propertyIndices] },
      request: { ...trade.request, propertyIndices: [...trade.request.propertyIndices] },
    };
  }
  return {
    ...state,
    players,
    ownership,
    bank: { ...state.bank },
    decks: {
      ...state.decks,
      surpriseOrder: [...state.decks.surpriseOrder],
      luckyBagOrder: [...state.decks.luckyBagOrder],
    },
    tileLandCounts: { ...state.tileLandCounts },
    pendingTrades,
    pendingDebt: state.pendingDebt
      ? {
          ...state.pendingDebt,
          splitCreditorIds: state.pendingDebt.splitCreditorIds
            ? [...state.pendingDebt.splitCreditorIds]
            : undefined,
          followUpQueue: state.pendingDebt.followUpQueue
            ? state.pendingDebt.followUpQueue.map((q) => ({ ...q }))
            : undefined,
        }
      : null,
    activeAuction: state.activeAuction
      ? {
          ...state.activeAuction,
          eligiblePlayerIds: [...state.activeAuction.eligiblePlayerIds],
          passedPlayerIds: [...state.activeAuction.passedPlayerIds],
          queueTileIndices: [...state.activeAuction.queueTileIndices],
        }
      : null,
  };
}

export function assertCurrentPlayer(state: GameState, playerId: string): PlayerState {
  if (state.phase === 'GAME_OVER') {
    throw new EngineError('GAME_OVER', 'The game has already ended.');
  }
  const currentId = getCurrentPlayerId(state);
  if (playerId !== currentId) {
    throw new EngineError('NOT_YOUR_TURN', 'It is not your turn.');
  }
  const player = state.players[playerId];
  if (!player || player.bankrupt) {
    throw new EngineError('PLAYER_BANKRUPT', 'Bankrupt players cannot act.');
  }
  return player;
}

export function assertActivePlayer(state: GameState, playerId: string): PlayerState {
  if (state.phase === 'GAME_OVER') {
    throw new EngineError('GAME_OVER', 'The game has already ended.');
  }
  const player = state.players[playerId];
  if (!player || player.bankrupt) {
    throw new EngineError('PLAYER_BANKRUPT', 'Bankrupt players cannot act.');
  }
  return player;
}

export function postMovementPhase(state: GameState): 'AWAIT_ROLL' | 'AWAIT_END_TURN' {
  return state.canRollAgain ? 'AWAIT_ROLL' : 'AWAIT_END_TURN';
}

export function checkWinByLastStanding(state: GameState, events: GameEvent[]): boolean {
  const active = getActivePlayerIds(state);
  if (active.length === 1 && active[0] !== undefined) {
    state.phase = 'GAME_OVER';
    state.winnerId = active[0];
    state.winReason = 'LAST_PLAYER_STANDING';
    state.activeAuction = null;
    state.pendingDebt = null;
    state.pendingBuyTileIndex = null;
    events.push({
      type: 'GAME_ENDED',
      winnerId: active[0],
      reason: 'LAST_PLAYER_STANDING',
    });
    return true;
  }
  return false;
}

export function rotateTurnPointer(state: GameState, events: GameEvent[]): boolean {
  if (checkWinByLastStanding(state, events)) return true;

  const currentId = getCurrentPlayerId(state);
  const currentPlayer = state.players[currentId];
  if (currentPlayer && !currentPlayer.bankrupt) {
    currentPlayer.stats.turnsTaken += 1;
    currentPlayer.stats.netWorthHistory.push(calculateNetWorth(state, currentId));
  }
  state.turnCount += 1;
  state.consecutiveDoubles = 0;
  state.canRollAgain = false;
  events.push({ type: 'TURN_ENDED', playerId: currentId });

  const totalSlots = state.turnOrder.length;
  let nextIdx = state.turnIndex;
  let wrapped = false;

  for (let offset = 1; offset <= totalSlots; offset++) {
    const candidate = (state.turnIndex + offset) % totalSlots;
    if (candidate <= state.turnIndex) {
      wrapped = true;
    }
    const candidateId = state.turnOrder[candidate];
    if (candidateId !== undefined && !state.players[candidateId]?.bankrupt) {
      nextIdx = candidate;
      break;
    }
  }

  state.turnIndex = nextIdx;

  if (wrapped) {
    state.roundNumber += 1;
    if (state.settings.roundLimit > 0 && state.roundNumber > state.settings.roundLimit) {
      let bestId = getActivePlayerIds(state)[0] ?? getCurrentPlayerId(state);
      let bestWorth = -Infinity;
      for (const pid of state.turnOrder) {
        const p = state.players[pid];
        if (!p || p.bankrupt) continue;
        const worth = calculateNetWorth(state, pid);
        if (worth > bestWorth) {
          bestWorth = worth;
          bestId = pid;
        }
      }
      state.phase = 'GAME_OVER';
      state.winnerId = bestId;
      state.winReason = 'ROUND_LIMIT';
      events.push({ type: 'GAME_ENDED', winnerId: bestId, reason: 'ROUND_LIMIT' });
      return true;
    }
  }

  return false;
}

export function advanceTurn(state: GameState, events: GameEvent[]): void {
  if (rotateTurnPointer(state, events)) return;

  state.phase = 'AWAIT_ROLL';
  const nextPlayerId = getCurrentPlayerId(state);
  events.push({ type: 'TURN_STARTED', playerId: nextPlayerId, roundNumber: state.roundNumber });
}

export function normalizeTileIndex(raw: number): number {
  return ((raw % BOARD_TILE_COUNT) + BOARD_TILE_COUNT) % BOARD_TILE_COUNT;
}
