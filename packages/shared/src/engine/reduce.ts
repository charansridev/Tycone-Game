import {
  BOARD_TILE_COUNT,
  MAX_CONSECUTIVE_DOUBLES,
  MAX_TIMEOUT_ATTEMPTS,
  TIMEOUT_FINE,
  TIMEOUT_TILE_INDEX,
} from '../constants.js';
import { rollTwoDice } from '../rng.js';
import type { GameAction } from '../schemas/actions.js';
import type { BoardTile } from '../schemas/edition.js';
import {
  EngineError,
  type GameEvent,
  type GameState,
  type PlayerState,
  type ReduceContext,
  type ReduceResult,
} from '../types/game.js';
import { calculateRent } from './rent.js';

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

function cloneState(state: GameState): GameState {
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
    pendingTrades: { ...state.pendingTrades },
    pendingDebt: state.pendingDebt ? { ...state.pendingDebt } : null,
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

function assertCurrentPlayer(state: GameState, playerId: string): PlayerState {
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

function sendPlayerToTimeout(
  state: GameState,
  player: PlayerState,
  reason: 'THREE_DOUBLES' | 'LANDED_ON_GO_TO_TIMEOUT' | 'CARD',
  events: GameEvent[],
): void {
  player.position = TIMEOUT_TILE_INDEX;
  player.inTimeout = true;
  player.timeoutAttempts = 0;
  player.stats.timeoutVisits += 1;
  state.consecutiveDoubles = 0;
  state.canRollAgain = false;
  state.phase = 'AWAIT_END_TURN';
  events.push({ type: 'SENT_TO_TIMEOUT', playerId: player.id, reason });
}

function postMovementPhase(state: GameState): 'AWAIT_ROLL' | 'AWAIT_END_TURN' {
  return state.canRollAgain ? 'AWAIT_ROLL' : 'AWAIT_END_TURN';
}

function movePlayerAndResolve(
  state: GameState,
  player: PlayerState,
  steps: number,
  diceTotal: number,
  events: GameEvent[],
): void {
  const from = player.position;
  const rawDest = from + steps;
  const to = ((rawDest % BOARD_TILE_COUNT) + BOARD_TILE_COUNT) % BOARD_TILE_COUNT;

  if (steps > 0 && rawDest >= BOARD_TILE_COUNT && state.settings.startSalary > 0) {
    player.cash += state.settings.startSalary;
    events.push({
      type: 'PASSED_START',
      playerId: player.id,
      amount: state.settings.startSalary,
    });
  }

  player.position = to;
  state.tileLandCounts[to] = (state.tileLandCounts[to] ?? 0) + 1;
  events.push({ type: 'PLAYER_MOVED', playerId: player.id, from, to, steps });

  resolveLanding(state, player, to, diceTotal, events);
}

function resolveLanding(
  state: GameState,
  player: PlayerState,
  tileIndex: number,
  diceTotal: number,
  events: GameEvent[],
): void {
  const tile = getTile(state, tileIndex);

  switch (tile.type) {
    case 'start':
    case 'timeout': {
      state.phase = postMovementPhase(state);
      return;
    }

    case 'holiday': {
      if (state.settings.vacationCash && state.bank.holidayPot > 0) {
        const pot = state.bank.holidayPot;
        state.bank.holidayPot = 0;
        player.cash += pot;
        events.push({ type: 'HOLIDAY_POT_COLLECTED', playerId: player.id, amount: pot });
      }
      state.phase = postMovementPhase(state);
      return;
    }

    case 'go_to_timeout': {
      sendPlayerToTimeout(state, player, 'LANDED_ON_GO_TO_TIMEOUT', events);
      return;
    }

    case 'tax': {
      const taxAmount = tile.taxAmount ?? 100;
      if (player.cash >= taxAmount) {
        player.cash -= taxAmount;
        player.stats.taxesPaid += taxAmount;
        if (state.settings.vacationCash) {
          state.bank.holidayPot += taxAmount;
        }
        events.push({ type: 'TAX_PAID', playerId: player.id, tileIndex, amount: taxAmount });
        state.phase = postMovementPhase(state);
      } else {
        state.pendingDebt = {
          debtorId: player.id,
          creditorId: null,
          amount: taxAmount,
          reason: tile.name,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        };
        state.phase = 'AWAIT_DEBT_RESOLUTION';
        events.push({
          type: 'DEBT_INCURRED',
          debtorId: player.id,
          creditorId: null,
          amount: taxAmount,
        });
      }
      return;
    }

    case 'city':
    case 'airport':
    case 'utility': {
      const prop = state.ownership[tileIndex];
      if (!prop) {
        state.pendingBuyTileIndex = tileIndex;
        state.phase = 'AWAIT_BUY_DECISION';
        return;
      }

      if (prop.ownerId === player.id) {
        state.phase = postMovementPhase(state);
        return;
      }

      const owner = state.players[prop.ownerId];
      if (!owner || owner.bankrupt) {
        state.phase = postMovementPhase(state);
        return;
      }

      const rent = calculateRent({
        tile,
        tiles: state.edition.tiles,
        ownership: state.ownership,
        owner,
        settings: state.settings,
        diceTotal,
      });

      if (rent <= 0) {
        state.phase = postMovementPhase(state);
        return;
      }

      if (player.cash >= rent) {
        player.cash -= rent;
        owner.cash += rent;
        player.stats.rentPaid += rent;
        owner.stats.rentCollected += rent;
        events.push({
          type: 'RENT_PAID',
          fromPlayerId: player.id,
          toPlayerId: owner.id,
          tileIndex,
          amount: rent,
        });
        state.phase = postMovementPhase(state);
      } else {
        state.pendingDebt = {
          debtorId: player.id,
          creditorId: owner.id,
          amount: rent,
          reason: `Rent at ${tile.name}`,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        };
        state.phase = 'AWAIT_DEBT_RESOLUTION';
        events.push({
          type: 'DEBT_INCURRED',
          debtorId: player.id,
          creditorId: owner.id,
          amount: rent,
        });
      }
      return;
    }

    case 'surprise':
    case 'lucky_bag': {
      // Full card effects implemented in Milestone 3
      events.push({
        type: 'CARD_SPACE_LANDED',
        playerId: player.id,
        deck: tile.type,
        tileIndex,
      });
      state.phase = postMovementPhase(state);
      return;
    }
  }
}

function handleRollDice(
  state: GameState,
  player: PlayerState,
  ctx: ReduceContext | undefined,
  events: GameEvent[],
): void {
  if (state.phase !== 'AWAIT_ROLL') {
    throw new EngineError('INVALID_PHASE', 'Cannot roll dice right now.');
  }

  let dice: [number, number];
  if (ctx?.forcedDice) {
    dice = ctx.forcedDice;
  } else {
    const rolled = rollTwoDice(state.rngState);
    dice = rolled.dice;
    state.rngState = rolled.nextState;
  }

  const [d1, d2] = dice;
  const isDoubles = d1 === d2;
  const total = d1 + d2;
  state.lastDice = dice;

  if (isDoubles) {
    player.stats.doublesRolled += 1;
  }
  events.push({ type: 'DICE_ROLLED', playerId: player.id, dice, isDoubles });

  if (player.inTimeout) {
    if (isDoubles) {
      player.inTimeout = false;
      player.timeoutAttempts = 0;
      state.consecutiveDoubles = 0;
      state.canRollAgain = false;
      events.push({ type: 'EXITED_TIMEOUT', playerId: player.id, reason: 'DOUBLES' });
      movePlayerAndResolve(state, player, total, total, events);
      return;
    }

    player.timeoutAttempts += 1;
    if (player.timeoutAttempts >= MAX_TIMEOUT_ATTEMPTS) {
      if (player.cash >= TIMEOUT_FINE) {
        player.cash -= TIMEOUT_FINE;
        player.inTimeout = false;
        player.timeoutAttempts = 0;
        state.consecutiveDoubles = 0;
        state.canRollAgain = false;
        events.push({
          type: 'EXITED_TIMEOUT',
          playerId: player.id,
          reason: 'THIRD_ATTEMPT_FINE',
        });
        movePlayerAndResolve(state, player, total, total, events);
      } else {
        state.pendingDebt = {
          debtorId: player.id,
          creditorId: null,
          amount: TIMEOUT_FINE,
          reason: 'Time-Out exit fine',
          resumeAfterDebt: { type: 'MOVE_AFTER_TIMEOUT', steps: total },
        };
        state.phase = 'AWAIT_DEBT_RESOLUTION';
        events.push({
          type: 'DEBT_INCURRED',
          debtorId: player.id,
          creditorId: null,
          amount: TIMEOUT_FINE,
        });
      }
      return;
    }

    state.canRollAgain = false;
    state.phase = 'AWAIT_END_TURN';
    events.push({
      type: 'STAYED_IN_TIMEOUT',
      playerId: player.id,
      attempt: player.timeoutAttempts,
    });
    return;
  }

  if (isDoubles) {
    state.consecutiveDoubles += 1;
    if (state.consecutiveDoubles >= MAX_CONSECUTIVE_DOUBLES) {
      sendPlayerToTimeout(state, player, 'THREE_DOUBLES', events);
      return;
    }
    state.canRollAgain = true;
  } else {
    state.consecutiveDoubles = 0;
    state.canRollAgain = false;
  }

  movePlayerAndResolve(state, player, total, total, events);
}

function handleBuyProperty(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_BUY_DECISION' || state.pendingBuyTileIndex === null) {
    throw new EngineError('INVALID_PHASE', 'No property is waiting to be bought.');
  }

  const tileIndex = state.pendingBuyTileIndex;
  const tile = getTile(state, tileIndex);
  const price = tile.price;
  if (price === undefined) {
    throw new EngineError('NOT_PURCHASABLE', `${tile.name} cannot be purchased.`);
  }
  if (state.ownership[tileIndex]) {
    throw new EngineError('ALREADY_OWNED', `${tile.name} is already owned.`);
  }
  if (player.cash < price) {
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `You need ${state.edition.currencySymbol}${price} to buy ${tile.name}.`,
    );
  }

  player.cash -= price;
  player.stats.propertiesBought += 1;
  state.ownership[tileIndex] = {
    ownerId: player.id,
    houses: 0,
    hasPalace: false,
    mortgaged: false,
  };
  state.pendingBuyTileIndex = null;
  events.push({ type: 'PROPERTY_BOUGHT', playerId: player.id, tileIndex, price });
  state.phase = postMovementPhase(state);
}

function handleDeclineProperty(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_BUY_DECISION' || state.pendingBuyTileIndex === null) {
    throw new EngineError('INVALID_PHASE', 'No property purchase to decline.');
  }

  const tileIndex = state.pendingBuyTileIndex;
  state.pendingBuyTileIndex = null;
  events.push({ type: 'PROPERTY_DECLINED', playerId: player.id, tileIndex });
  // Auctions when auctionUnbought=true will be wired in Milestone 3
  state.phase = postMovementPhase(state);
}

function handlePayTimeoutFine(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_ROLL') {
    throw new EngineError('INVALID_PHASE', 'You can only pay the Time-Out fine before rolling.');
  }
  if (!player.inTimeout) {
    throw new EngineError('NOT_IN_TIMEOUT', 'You are not in Time-Out.');
  }
  if (player.cash < TIMEOUT_FINE) {
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `You need ${state.edition.currencySymbol}${TIMEOUT_FINE} to pay the Time-Out fine.`,
    );
  }

  player.cash -= TIMEOUT_FINE;
  player.inTimeout = false;
  player.timeoutAttempts = 0;
  events.push({ type: 'EXITED_TIMEOUT', playerId: player.id, reason: 'PAID_FINE' });
}

function handleUseTimeoutCard(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_ROLL') {
    throw new EngineError('INVALID_PHASE', 'You can only use a get-out card before rolling.');
  }
  if (!player.inTimeout) {
    throw new EngineError('NOT_IN_TIMEOUT', 'You are not in Time-Out.');
  }
  if (player.getOutCards <= 0) {
    throw new EngineError('NO_GET_OUT_CARD', 'You do not have a Get-Out-of-Time-Out card.');
  }

  player.getOutCards -= 1;
  player.inTimeout = false;
  player.timeoutAttempts = 0;
  events.push({ type: 'EXITED_TIMEOUT', playerId: player.id, reason: 'USED_CARD' });
}

function handleEndTurn(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError('INVALID_PHASE', 'Cannot end turn right now.');
  }

  player.stats.turnsTaken += 1;
  player.stats.netWorthHistory.push(calculateNetWorth(state, player.id));
  state.turnCount += 1;
  state.consecutiveDoubles = 0;
  state.canRollAgain = false;
  events.push({ type: 'TURN_ENDED', playerId: player.id });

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

  if (wrapped) {
    state.roundNumber += 1;
    if (state.settings.roundLimit > 0 && state.roundNumber > state.settings.roundLimit) {
      let bestId = player.id;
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
      return;
    }
  }

  state.turnIndex = nextIdx;
  state.phase = 'AWAIT_ROLL';
  const nextPlayerId = getCurrentPlayerId(state);
  events.push({ type: 'TURN_STARTED', playerId: nextPlayerId, roundNumber: state.roundNumber });
}

export function reduce(
  prevState: GameState,
  action: GameAction,
  ctx?: ReduceContext,
): ReduceResult {
  const state = cloneState(prevState);
  const events: GameEvent[] = [];

  switch (action.type) {
    case 'ROLL_DICE': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleRollDice(state, player, ctx, events);
      return { state, events };
    }
    case 'BUY_PROPERTY': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleBuyProperty(state, player, events);
      return { state, events };
    }
    case 'DECLINE_PROPERTY': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleDeclineProperty(state, player, events);
      return { state, events };
    }
    case 'PAY_TIMEOUT_FINE': {
      const player = assertCurrentPlayer(state, action.playerId);
      handlePayTimeoutFine(state, player, events);
      return { state, events };
    }
    case 'USE_TIMEOUT_CARD': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleUseTimeoutCard(state, player, events);
      return { state, events };
    }
    case 'END_TURN': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleEndTurn(state, player, events);
      return { state, events };
    }
    default: {
      throw new EngineError(
        'UNSUPPORTED_ACTION',
        `Action ${action.type} is not yet implemented in core engine.`,
      );
    }
  }
}
