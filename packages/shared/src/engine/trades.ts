import { MORTGAGE_INTEREST_RATE } from '../constants.js';
import type { TradeBundle } from '../schemas/actions.js';
import { EngineError, type GameEvent, type GameState } from '../types/game.js';
import { assertActivePlayer, getTile, hasBuildingsInGroup } from './helpers.js';

function validateBundleOwnership(state: GameState, ownerId: string, bundle: TradeBundle): void {
  const owner = assertActivePlayer(state, ownerId);
  if (owner.cash < bundle.cash) {
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `${owner.name} does not have ${state.edition.currencySymbol}${bundle.cash}.`,
    );
  }
  if (owner.getOutCards < bundle.getOutCards) {
    throw new EngineError('NO_GET_OUT_CARD', `${owner.name} does not have enough get-out cards.`);
  }

  const seen = new Set<number>();
  for (const idx of bundle.propertyIndices) {
    if (seen.has(idx)) {
      throw new EngineError('DUPLICATE_PROPERTY', 'Duplicate property in trade bundle.');
    }
    seen.add(idx);

    const tile = getTile(state, idx);
    const prop = state.ownership[idx];
    if (!prop || prop.ownerId !== ownerId) {
      throw new EngineError('NOT_OWNER', `${owner.name} does not own ${tile.name}.`);
    }
    if (
      tile.type === 'city' &&
      tile.groupId !== undefined &&
      hasBuildingsInGroup(state, tile.groupId)
    ) {
      throw new EngineError(
        'BUILDINGS_IN_GROUP',
        `Sell all buildings in ${tile.name}'s country group before trading it.`,
      );
    }
  }
}

function isEmptyBundle(b: TradeBundle): boolean {
  return b.cash === 0 && b.propertyIndices.length === 0 && b.getOutCards === 0;
}

function calculateMortgageTransferFee(
  state: GameState,
  propertyIndices: readonly number[],
): number {
  let fee = 0;
  for (const idx of propertyIndices) {
    const prop = state.ownership[idx];
    const tile = state.edition.tiles[idx];
    if (prop?.mortgaged && tile?.price !== undefined) {
      const mortgageVal = Math.floor(tile.price * 0.5);
      fee += Math.ceil(mortgageVal * MORTGAGE_INTEREST_RATE);
    }
  }
  return fee;
}

export function handleProposeTrade(
  state: GameState,
  fromPlayerId: string,
  toPlayerId: string,
  offer: TradeBundle,
  request: TradeBundle,
  events: GameEvent[],
): void {
  if (!state.settings.tradingAllowed) {
    throw new EngineError('TRADING_DISABLED', 'Trading is disabled in room settings.');
  }
  if (state.phase === 'GAME_OVER' || state.phase === 'AUCTION') {
    throw new EngineError('INVALID_PHASE', 'Cannot propose trades right now.');
  }
  if (fromPlayerId === toPlayerId) {
    throw new EngineError('SELF_TRADE', 'You cannot trade with yourself.');
  }
  if (isEmptyBundle(offer) && isEmptyBundle(request)) {
    throw new EngineError('EMPTY_TRADE', 'Trade offer cannot be completely empty.');
  }

  validateBundleOwnership(state, fromPlayerId, offer);
  validateBundleOwnership(state, toPlayerId, request);

  const tradeId = `trade-${state.nextTradeSeq}`;
  state.nextTradeSeq += 1;

  state.pendingTrades[tradeId] = {
    id: tradeId,
    fromPlayerId,
    toPlayerId,
    offer: { ...offer, propertyIndices: [...offer.propertyIndices] },
    request: { ...request, propertyIndices: [...request.propertyIndices] },
    status: 'PENDING',
  };

  events.push({ type: 'TRADE_PROPOSED', tradeId, fromPlayerId, toPlayerId });
}

export function handleRespondTrade(
  state: GameState,
  playerId: string,
  tradeId: string,
  decision: 'ACCEPT' | 'DECLINE' | 'CANCEL',
  events: GameEvent[],
): void {
  if (state.phase === 'GAME_OVER') {
    throw new EngineError('GAME_OVER', 'The game has already ended.');
  }

  const trade = state.pendingTrades[tradeId];
  if (trade?.status !== 'PENDING') {
    throw new EngineError('TRADE_NOT_FOUND', 'Trade offer is no longer pending.');
  }

  if (decision === 'CANCEL') {
    if (playerId !== trade.fromPlayerId) {
      throw new EngineError('NOT_PROPOSER', 'Only the proposer can cancel this trade.');
    }
    trade.status = 'CANCELLED';
    events.push({ type: 'TRADE_RESOLVED', tradeId, status: 'CANCELLED' });
    return;
  }

  if (playerId !== trade.toPlayerId) {
    throw new EngineError('NOT_RECIPIENT', 'Only the trade recipient can accept or decline.');
  }

  if (decision === 'DECLINE') {
    trade.status = 'DECLINED';
    events.push({ type: 'TRADE_RESOLVED', tradeId, status: 'DECLINED' });
    return;
  }

  // ACCEPT: re-validate all assets at acceptance time
  validateBundleOwnership(state, trade.fromPlayerId, trade.offer);
  validateBundleOwnership(state, trade.toPlayerId, trade.request);

  const fromPlayer = state.players[trade.fromPlayerId];
  const toPlayer = state.players[trade.toPlayerId];
  if (!fromPlayer || !toPlayer) {
    throw new EngineError('PLAYER_NOT_FOUND', 'Trade participant not found.');
  }

  const toMortgageFee = calculateMortgageTransferFee(state, trade.offer.propertyIndices);
  const fromMortgageFee = calculateMortgageTransferFee(state, trade.request.propertyIndices);

  const fromCashAfter = fromPlayer.cash - trade.offer.cash + trade.request.cash - fromMortgageFee;
  const toCashAfter = toPlayer.cash - trade.request.cash + trade.offer.cash - toMortgageFee;

  if (fromCashAfter < 0) {
    throw new EngineError(
      'INSUFFICIENT_MORTGAGE_FEE',
      `${fromPlayer.name} needs ${state.edition.currencySymbol}${Math.abs(fromCashAfter)} more to cover the 10% mortgage transfer fee.`,
    );
  }
  if (toCashAfter < 0) {
    throw new EngineError(
      'INSUFFICIENT_MORTGAGE_FEE',
      `${toPlayer.name} needs ${state.edition.currencySymbol}${Math.abs(toCashAfter)} more to cover the 10% mortgage transfer fee.`,
    );
  }

  fromPlayer.cash = fromCashAfter;
  toPlayer.cash = toCashAfter;

  fromPlayer.getOutCards =
    fromPlayer.getOutCards - trade.offer.getOutCards + trade.request.getOutCards;
  toPlayer.getOutCards = toPlayer.getOutCards - trade.request.getOutCards + trade.offer.getOutCards;

  for (const idx of trade.offer.propertyIndices) {
    const prop = state.ownership[idx];
    if (prop) prop.ownerId = toPlayer.id;
  }
  for (const idx of trade.request.propertyIndices) {
    const prop = state.ownership[idx];
    if (prop) prop.ownerId = fromPlayer.id;
  }

  trade.status = 'ACCEPTED';
  events.push({ type: 'TRADE_RESOLVED', tradeId, status: 'ACCEPTED' });
}

export function cancelTradesForPlayer(
  state: GameState,
  playerId: string,
  events: GameEvent[],
): void {
  for (const trade of Object.values(state.pendingTrades)) {
    if (
      trade.status === 'PENDING' &&
      (trade.fromPlayerId === playerId || trade.toPlayerId === playerId)
    ) {
      trade.status = 'CANCELLED';
      events.push({ type: 'TRADE_RESOLVED', tradeId: trade.id, status: 'CANCELLED' });
    }
  }
}
