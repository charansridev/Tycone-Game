import { MAX_HOUSES_PER_CITY, MORTGAGE_INTEREST_RATE, TIMEOUT_FINE } from '../constants.js';
import type { GameAction } from '../schemas/actions.js';
import type { BotDifficulty, GameState, PlayerState } from '../types/game.js';
import { getCurrentPlayerId, hasBuildingsInGroup, hasMortgageInGroup } from './helpers.js';
import { getGroupTileIndices, ownsFullSet } from './rent.js';

function getPlayer(state: GameState, id: string): PlayerState | undefined {
  const p = state.players[id];
  return p && !p.bankrupt ? p : undefined;
}

function findUnmortgageCandidate(state: GameState, player: PlayerState): number | null {
  const reserve = player.botDifficulty === 'hard' ? 150 : 100;
  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    if (prop.ownerId !== player.id || !prop.mortgaged) continue;
    const idx = Number(idxStr);
    const tile = state.edition.tiles[idx];
    if (!tile?.price) continue;
    const mVal = Math.floor(tile.price * 0.5);
    const cost = mVal + Math.ceil(mVal * MORTGAGE_INTEREST_RATE);
    if (player.cash - cost >= reserve) {
      return idx;
    }
  }
  return null;
}

function findBuildCandidate(
  state: GameState,
  player: PlayerState,
  difficulty: BotDifficulty,
): number | null {
  const reserve = difficulty === 'hard' ? 100 : difficulty === 'medium' ? 200 : 350;
  for (const group of state.edition.groups) {
    if (!ownsFullSet(state.ownership, state.edition.tiles, player.id, group.id)) continue;
    if (hasMortgageInGroup(state, group.id)) continue;
    if (player.cash - group.houseCost < reserve) continue;

    const indices = getGroupTileIndices(state.edition.tiles, group.id);
    const levels = indices.map((idx) => {
      const p = state.ownership[idx];
      return p?.hasPalace ? 5 : (p?.houses ?? 0);
    });
    const minLevel = Math.min(...levels);
    if (minLevel >= 5) continue;

    if (minLevel < MAX_HOUSES_PER_CITY) {
      if (state.settings.limitedBuildings && state.bank.homestays < 1) continue;
    } else {
      if (state.settings.limitedBuildings && state.bank.palaces < 1) continue;
    }

    const targetIdx = indices.find((idx) => {
      const p = state.ownership[idx];
      const lvl = p?.hasPalace ? 5 : (p?.houses ?? 0);
      return lvl === minLevel;
    });
    if (targetIdx !== undefined) return targetIdx;
  }
  return null;
}

function findLiquidationAction(state: GameState, player: PlayerState): GameAction {
  // 1. Sell buildings (highest level in group first for even-sell)
  for (const group of state.edition.groups) {
    const indices = getGroupTileIndices(state.edition.tiles, group.id);
    const ownedInGroup = indices.filter((idx) => state.ownership[idx]?.ownerId === player.id);
    if (ownedInGroup.length === 0) continue;

    let bestIdx: number | null = null;
    let maxLvl = 0;
    for (const idx of ownedInGroup) {
      const prop = state.ownership[idx];
      const lvl = prop?.hasPalace ? 5 : (prop?.houses ?? 0);
      if (lvl > maxLvl) {
        if (
          prop?.hasPalace &&
          state.settings.limitedBuildings &&
          state.bank.homestays < MAX_HOUSES_PER_CITY
        ) {
          continue;
        }
        maxLvl = lvl;
        bestIdx = idx;
      }
    }
    if (bestIdx !== null && maxLvl > 0) {
      return { type: 'SELL_BUILDING', playerId: player.id, tileIndex: bestIdx };
    }
  }

  // 2. Mortgage unmortgaged property without buildings in its group
  if (state.settings.mortgageAllowed) {
    for (const [idxStr, prop] of Object.entries(state.ownership)) {
      if (prop.ownerId !== player.id || prop.mortgaged) continue;
      const idx = Number(idxStr);
      const tile = state.edition.tiles[idx];
      if (!tile) continue;
      if (
        tile.type === 'city' &&
        tile.groupId !== undefined &&
        hasBuildingsInGroup(state, tile.groupId)
      ) {
        continue;
      }
      return { type: 'MORTGAGE_PROPERTY', playerId: player.id, tileIndex: idx };
    }
  }

  // 3. Otherwise declare bankruptcy
  return { type: 'DECLARE_BANKRUPTCY', playerId: player.id };
}

/**
 * Picks a legal action for a bot player (or a disconnected human auto-play) given the current state.
 * Returns null if no action is required from `playerId` right now.
 */
export function chooseBotAction(
  state: GameState,
  playerId: string,
  difficultyOverride?: BotDifficulty,
): GameAction | null {
  if (state.phase === 'GAME_OVER') return null;
  const player = getPlayer(state, playerId);
  if (!player) return null;

  const difficulty: BotDifficulty = difficultyOverride ?? player.botDifficulty ?? 'medium';

  // Respond to pending trades aimed at this bot
  for (const trade of Object.values(state.pendingTrades)) {
    if (trade.status !== 'PENDING' || trade.toPlayerId !== playerId) continue;
    const gainValue =
      trade.offer.cash +
      trade.offer.propertyIndices.reduce((s, i) => s + (state.edition.tiles[i]?.price ?? 0), 0);
    const giveValue =
      trade.request.cash +
      trade.request.propertyIndices.reduce((s, i) => s + (state.edition.tiles[i]?.price ?? 0), 0);
    const accept =
      difficulty === 'easy' ? gainValue >= giveValue * 0.8 : gainValue >= giveValue * 1.05;
    return {
      type: 'RESPOND_TRADE',
      playerId,
      tradeId: trade.id,
      decision: accept ? 'ACCEPT' : 'DECLINE',
    };
  }

  // Debt resolution takes priority
  if (state.phase === 'AWAIT_DEBT_RESOLUTION') {
    if (state.pendingDebt?.debtorId !== playerId) return null;
    return findLiquidationAction(state, player);
  }

  // Active auction
  if (state.phase === 'AUCTION' && state.activeAuction) {
    const auction = state.activeAuction;
    if (
      !auction.eligiblePlayerIds.includes(playerId) ||
      auction.passedPlayerIds.includes(playerId) ||
      auction.highestBidderId === playerId
    ) {
      return null;
    }

    const tile = state.edition.tiles[auction.tileIndex];
    const listPrice = tile?.price ?? 100;
    const minBid = auction.highestBidderId === null ? 1 : auction.currentBid + 1;
    const maxWilling =
      difficulty === 'hard'
        ? Math.floor(listPrice * 1.15)
        : difficulty === 'medium'
          ? Math.floor(listPrice * 0.9)
          : Math.floor(listPrice * 0.65);

    if (minBid <= maxWilling && player.cash >= minBid + 50) {
      const increment = difficulty === 'hard' ? Math.min(10, maxWilling - minBid) : 0;
      return { type: 'PLACE_BID', playerId, amount: minBid + Math.max(0, increment) };
    }
    return { type: 'PASS_AUCTION', playerId };
  }

  // Only current turn player acts from here on
  if (getCurrentPlayerId(state) !== playerId) return null;

  if (state.phase === 'AWAIT_BUY_DECISION' && state.pendingBuyTileIndex !== null) {
    const tile = state.edition.tiles[state.pendingBuyTileIndex];
    const price = tile?.price ?? 0;
    const reserve = difficulty === 'hard' ? 40 : difficulty === 'medium' ? 100 : 250;
    if (player.cash >= price + reserve || (difficulty === 'hard' && player.cash >= price)) {
      return { type: 'BUY_PROPERTY', playerId };
    }
    return { type: 'DECLINE_PROPERTY', playerId };
  }

  if (state.phase === 'AWAIT_ROLL') {
    if (player.inTimeout) {
      if (player.getOutCards > 0) {
        return { type: 'USE_TIMEOUT_CARD', playerId };
      }
      if (difficulty !== 'easy' && player.cash >= TIMEOUT_FINE + 150) {
        return { type: 'PAY_TIMEOUT_FINE', playerId };
      }
    }
    return { type: 'ROLL_DICE', playerId };
  }

  if (state.phase === 'AWAIT_END_TURN') {
    const unmortIdx = findUnmortgageCandidate(state, player);
    if (unmortIdx !== null) {
      return { type: 'UNMORTGAGE_PROPERTY', playerId, tileIndex: unmortIdx };
    }
    const buildIdx = findBuildCandidate(state, player, difficulty);
    if (buildIdx !== null) {
      return { type: 'BUILD_BUILDING', playerId, tileIndex: buildIdx };
    }
    return { type: 'END_TURN', playerId };
  }

  return null;
}
