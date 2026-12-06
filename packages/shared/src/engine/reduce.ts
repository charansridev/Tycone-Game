import { MAX_CONSECUTIVE_DOUBLES, MAX_TIMEOUT_ATTEMPTS, TIMEOUT_FINE } from '../constants.js';
import { rollTwoDice } from '../rng.js';
import type { GameAction } from '../schemas/actions.js';
import {
  EngineError,
  type GameEvent,
  type GameState,
  type PlayerState,
  type ReduceContext,
  type ReduceResult,
} from '../types/game.js';
import {
  handlePassAuction,
  handlePlaceBid,
  handleResolveAuctionTimeout,
  startAuction,
} from './auctions.js';
import {
  handleBuildBuilding,
  handleMortgageProperty,
  handleSellBuilding,
  handleUnmortgageProperty,
} from './buildings.js';
import { handleDeclareBankruptcy, incurOrPayDebt, tryAutoSettleDebt } from './debt.js';
import {
  advanceTurn,
  assertCurrentPlayer,
  cloneState,
  getTile,
  postMovementPhase,
} from './helpers.js';
import { movePlayerAndResolve, resumeAfterDebtSettled, sendPlayerToTimeout } from './movement.js';
import { handleProposeTrade, handleRespondTrade } from './trades.js';

export { calculateNetWorth, getCurrentPlayerId, getTile } from './helpers.js';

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
      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: null,
          amount: TIMEOUT_FINE,
          reason: 'Time-Out exit fine',
          resumeAfterDebt: { type: 'MOVE_AFTER_TIMEOUT', steps: total },
        },
        events,
      );
      if (res !== null) {
        resumeAfterDebtSettled(state, res, events);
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

  if (state.settings.auctionUnbought) {
    startAuction(state, [tileIndex], postMovementPhase(state), events);
  } else {
    state.phase = postMovementPhase(state);
  }
}

function handlePayTimeoutFine(state: GameState, player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_ROLL' && state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError(
      'INVALID_PHASE',
      'You can only pay the Time-Out fine before rolling or at the end of your turn.',
    );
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
  if (state.phase !== 'AWAIT_ROLL' && state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError(
      'INVALID_PHASE',
      'You can only use a get-out card before rolling or at the end of your turn.',
    );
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

function handleEndTurn(state: GameState, _player: PlayerState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_END_TURN') {
    throw new EngineError('INVALID_PHASE', 'Cannot end turn right now.');
  }
  advanceTurn(state, events);
}

function maybeSettlePendingDebt(state: GameState, events: GameEvent[]): void {
  if (state.phase !== 'AWAIT_DEBT_RESOLUTION') return;
  const resume = tryAutoSettleDebt(state, events);
  if (resume !== null) {
    resumeAfterDebtSettled(state, resume, events);
  }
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
    case 'PLACE_BID': {
      handlePlaceBid(state, action.playerId, action.amount, events);
      return { state, events };
    }
    case 'PASS_AUCTION': {
      handlePassAuction(state, action.playerId, events);
      return { state, events };
    }
    case 'RESOLVE_AUCTION_TIMEOUT': {
      handleResolveAuctionTimeout(state, events);
      return { state, events };
    }
    case 'BUILD_BUILDING': {
      handleBuildBuilding(state, action.playerId, action.tileIndex, events);
      return { state, events };
    }
    case 'SELL_BUILDING': {
      handleSellBuilding(state, action.playerId, action.tileIndex, events);
      maybeSettlePendingDebt(state, events);
      return { state, events };
    }
    case 'MORTGAGE_PROPERTY': {
      handleMortgageProperty(state, action.playerId, action.tileIndex, events);
      maybeSettlePendingDebt(state, events);
      return { state, events };
    }
    case 'UNMORTGAGE_PROPERTY': {
      handleUnmortgageProperty(state, action.playerId, action.tileIndex, events);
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
    case 'PROPOSE_TRADE': {
      handleProposeTrade(
        state,
        action.playerId,
        action.toPlayerId,
        action.offer,
        action.request,
        events,
      );
      return { state, events };
    }
    case 'RESPOND_TRADE': {
      handleRespondTrade(state, action.playerId, action.tradeId, action.decision, events);
      maybeSettlePendingDebt(state, events);
      return { state, events };
    }
    case 'DECLARE_BANKRUPTCY': {
      const resume = handleDeclareBankruptcy(state, action.playerId, events);
      if (resume !== null) {
        resumeAfterDebtSettled(state, resume, events);
      }
      return { state, events };
    }
    case 'END_TURN': {
      const player = assertCurrentPlayer(state, action.playerId);
      handleEndTurn(state, player, events);
      return { state, events };
    }
  }
}
