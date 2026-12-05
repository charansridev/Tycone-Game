import { EngineError, type GameEvent, type GameState } from '../types/game.js';
import { assertActivePlayer, getActivePlayerIds, getCurrentPlayerId, getTile } from './helpers.js';

export function startAuction(
  state: GameState,
  tileIndices: number[],
  returnPhase: 'AWAIT_ROLL' | 'AWAIT_END_TURN',
  events: GameEvent[],
  advanceTurnOnFinish = false,
): void {
  const [firstTile, ...rest] = tileIndices;
  if (firstTile === undefined) {
    state.phase = advanceTurnOnFinish ? 'AWAIT_ROLL' : returnPhase;
    if (advanceTurnOnFinish) {
      events.push({
        type: 'TURN_STARTED',
        playerId: getCurrentPlayerId(state),
        roundNumber: state.roundNumber,
      });
    }
    return;
  }

  const eligiblePlayerIds = getActivePlayerIds(state);
  state.activeAuction = {
    tileIndex: firstTile,
    currentBid: 0,
    highestBidderId: null,
    eligiblePlayerIds,
    passedPlayerIds: [],
    queueTileIndices: rest,
    returnPhase,
    advanceTurnOnFinish,
  };
  state.phase = 'AUCTION';
  events.push({ type: 'AUCTION_STARTED', tileIndex: firstTile });
}

function finalizeCurrentAuction(state: GameState, events: GameEvent[]): void {
  const auction = state.activeAuction;
  if (!auction) return;

  const {
    tileIndex,
    currentBid,
    highestBidderId,
    queueTileIndices,
    returnPhase,
    advanceTurnOnFinish,
  } = auction;

  if (highestBidderId !== null && currentBid > 0) {
    const winner = state.players[highestBidderId];
    if (winner && !winner.bankrupt && winner.cash >= currentBid) {
      winner.cash -= currentBid;
      winner.stats.propertiesBought += 1;
      state.ownership[tileIndex] = {
        ownerId: winner.id,
        houses: 0,
        hasPalace: false,
        mortgaged: false,
      };
      events.push({
        type: 'AUCTION_ENDED',
        tileIndex,
        winnerId: winner.id,
        price: currentBid,
      });
    } else {
      events.push({ type: 'AUCTION_ENDED', tileIndex, winnerId: null, price: 0 });
    }
  } else {
    events.push({ type: 'AUCTION_ENDED', tileIndex, winnerId: null, price: 0 });
  }

  state.activeAuction = null;

  if (queueTileIndices.length > 0) {
    startAuction(state, queueTileIndices, returnPhase, events, advanceTurnOnFinish);
  } else if (advanceTurnOnFinish) {
    state.phase = 'AWAIT_ROLL';
    events.push({
      type: 'TURN_STARTED',
      playerId: getCurrentPlayerId(state),
      roundNumber: state.roundNumber,
    });
  } else {
    state.phase = returnPhase;
  }
}

export function handlePlaceBid(
  state: GameState,
  playerId: string,
  amount: number,
  events: GameEvent[],
): void {
  if (state.phase !== 'AUCTION' || !state.activeAuction) {
    throw new EngineError('NO_ACTIVE_AUCTION', 'There is no active auction.');
  }
  const player = assertActivePlayer(state, playerId);
  const auction = state.activeAuction;

  if (!auction.eligiblePlayerIds.includes(playerId)) {
    throw new EngineError('NOT_ELIGIBLE_BIDDER', 'You are not eligible in this auction.');
  }
  if (auction.passedPlayerIds.includes(playerId)) {
    throw new EngineError('ALREADY_PASSED', 'You already passed in this auction.');
  }
  if (auction.highestBidderId === playerId) {
    throw new EngineError('ALREADY_HIGHEST_BIDDER', 'You already hold the highest bid.');
  }

  const minBid = auction.highestBidderId === null ? 1 : auction.currentBid + 1;
  if (amount < minBid) {
    throw new EngineError(
      'BID_TOO_LOW',
      `Minimum bid is ${state.edition.currencySymbol}${minBid}.`,
    );
  }
  if (player.cash < amount) {
    const tile = getTile(state, auction.tileIndex);
    throw new EngineError(
      'INSUFFICIENT_FUNDS',
      `You do not have ${state.edition.currencySymbol}${amount} to bid on ${tile.name}.`,
    );
  }

  auction.currentBid = amount;
  auction.highestBidderId = playerId;
  events.push({
    type: 'AUCTION_BID',
    playerId,
    tileIndex: auction.tileIndex,
    amount,
  });

  // If all other eligible players have already passed, award immediately
  const remaining = auction.eligiblePlayerIds.filter((id) => !auction.passedPlayerIds.includes(id));
  if (remaining.length <= 1) {
    finalizeCurrentAuction(state, events);
  }
}

export function handlePassAuction(state: GameState, playerId: string, events: GameEvent[]): void {
  if (state.phase !== 'AUCTION' || !state.activeAuction) {
    throw new EngineError('NO_ACTIVE_AUCTION', 'There is no active auction.');
  }
  assertActivePlayer(state, playerId);
  const auction = state.activeAuction;

  if (!auction.eligiblePlayerIds.includes(playerId)) {
    throw new EngineError('NOT_ELIGIBLE_BIDDER', 'You are not in this auction.');
  }
  if (auction.passedPlayerIds.includes(playerId)) {
    return;
  }
  if (auction.highestBidderId === playerId) {
    throw new EngineError('CANNOT_PASS_HIGHEST', 'The highest bidder cannot pass.');
  }

  auction.passedPlayerIds.push(playerId);
  events.push({ type: 'AUCTION_PASSED', playerId, tileIndex: auction.tileIndex });

  const remaining = auction.eligiblePlayerIds.filter((id) => !auction.passedPlayerIds.includes(id));

  if (auction.highestBidderId !== null && remaining.length <= 1) {
    finalizeCurrentAuction(state, events);
  } else if (auction.highestBidderId === null && remaining.length === 0) {
    finalizeCurrentAuction(state, events);
  }
}

export function handleResolveAuctionTimeout(state: GameState, events: GameEvent[]): void {
  if (state.phase !== 'AUCTION' || !state.activeAuction) {
    throw new EngineError('NO_ACTIVE_AUCTION', 'There is no active auction.');
  }
  finalizeCurrentAuction(state, events);
}
