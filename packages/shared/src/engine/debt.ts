import { BUILDING_SELL_REFUND_RATE, MORTGAGE_INTEREST_RATE } from '../constants.js';
import {
  EngineError,
  type GameEvent,
  type GameState,
  type PendingDebt,
  type ResumeAfterDebt,
} from '../types/game.js';
import { startAuction } from './auctions.js';
import {
  assertActivePlayer,
  checkWinByLastStanding,
  getCurrentPlayerId,
  getGroup,
  postMovementPhase,
  rotateTurnPointer,
} from './helpers.js';
import { cancelTradesForPlayer } from './trades.js';

export function incurOrPayDebt(
  state: GameState,
  debt: PendingDebt,
  events: GameEvent[],
): ResumeAfterDebt | null {
  const debtor = state.players[debt.debtorId];
  if (!debtor || debtor.bankrupt) return debt.resumeAfterDebt;

  if (debtor.cash >= debt.amount) {
    applyDebtPayment(state, debt, events);
    return processFollowUpQueue(state, debt.followUpQueue, debt.resumeAfterDebt, events);
  }

  state.pendingDebt = debt;
  state.phase = 'AWAIT_DEBT_RESOLUTION';
  events.push({
    type: 'DEBT_INCURRED',
    debtorId: debt.debtorId,
    creditorId: debt.creditorId,
    amount: debt.amount,
  });
  return null;
}

function applyDebtPayment(state: GameState, debt: PendingDebt, events: GameEvent[]): void {
  const debtor = state.players[debt.debtorId];
  if (!debtor) return;

  debtor.cash -= debt.amount;

  if (debt.splitCreditorIds && debt.splitCreditorIds.length > 0) {
    const activeCreditors = debt.splitCreditorIds.filter((id) => !state.players[id]?.bankrupt);
    const perCreditor =
      activeCreditors.length > 0 ? Math.floor(debt.amount / activeCreditors.length) : 0;
    for (const cid of activeCreditors) {
      const creditor = state.players[cid];
      if (creditor) creditor.cash += perCreditor;
    }
  } else if (debt.creditorId !== null) {
    const creditor = state.players[debt.creditorId];
    if (creditor && !creditor.bankrupt) {
      creditor.cash += debt.amount;
      if (debt.reason.startsWith('Rent')) {
        debtor.stats.rentPaid += debt.amount;
        creditor.stats.rentCollected += debt.amount;
      }
    }
  } else {
    if (debt.reason.includes('Tax')) {
      debtor.stats.taxesPaid += debt.amount;
    }
    if (debt.depositToHolidayPot && state.settings.vacationCash) {
      state.bank.holidayPot += debt.amount;
    }
  }

  events.push({
    type: 'DEBT_SETTLED',
    debtorId: debt.debtorId,
    creditorId: debt.creditorId,
    amount: debt.amount,
  });
}

function processFollowUpQueue(
  state: GameState,
  queue: PendingDebt['followUpQueue'],
  finalResume: ResumeAfterDebt,
  events: GameEvent[],
): ResumeAfterDebt | null {
  if (!queue || queue.length === 0) {
    state.pendingDebt = null;
    return finalResume;
  }

  const remaining = [...queue];
  while (remaining.length > 0) {
    const next = remaining.shift();
    if (!next) break;
    const debtor = state.players[next.debtorId];
    if (!debtor || debtor.bankrupt) continue;

    const itemDebt: PendingDebt = {
      debtorId: next.debtorId,
      creditorId: next.creditorId,
      amount: next.amount,
      reason: next.reason,
      depositToHolidayPot: next.depositToHolidayPot,
      followUpQueue: remaining,
      resumeAfterDebt: finalResume,
    };

    if (debtor.cash >= itemDebt.amount) {
      applyDebtPayment(state, itemDebt, events);
    } else {
      state.pendingDebt = itemDebt;
      state.phase = 'AWAIT_DEBT_RESOLUTION';
      events.push({
        type: 'DEBT_INCURRED',
        debtorId: itemDebt.debtorId,
        creditorId: itemDebt.creditorId,
        amount: itemDebt.amount,
      });
      return null;
    }
  }

  state.pendingDebt = null;
  return finalResume;
}

export function tryAutoSettleDebt(state: GameState, events: GameEvent[]): ResumeAfterDebt | null {
  const debt = state.pendingDebt;
  if (!debt || state.phase !== 'AWAIT_DEBT_RESOLUTION') return null;

  const debtor = state.players[debt.debtorId];
  if (!debtor || debtor.cash < debt.amount) return null;

  applyDebtPayment(state, debt, events);
  state.pendingDebt = null;
  return processFollowUpQueue(state, debt.followUpQueue, debt.resumeAfterDebt, events);
}

function liquidateAllBuildings(state: GameState, playerId: string): void {
  const player = state.players[playerId];
  if (!player) return;

  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    if (prop.ownerId !== playerId) continue;
    const tile = state.edition.tiles[Number(idxStr)];
    if (tile?.type !== 'city' || tile.groupId === undefined) continue;
    const group = getGroup(state, tile.groupId);
    const refundPerUnit = Math.floor(group.houseCost * BUILDING_SELL_REFUND_RATE);

    if (prop.hasPalace) {
      prop.hasPalace = false;
      if (state.settings.limitedBuildings) {
        state.bank.palaces += 1;
      }
      player.cash += refundPerUnit * 5;
    } else if (prop.houses > 0) {
      if (state.settings.limitedBuildings) {
        state.bank.homestays += prop.houses;
      }
      player.cash += refundPerUnit * prop.houses;
      prop.houses = 0;
    }
  }
}

function returnPropertiesToBank(state: GameState, playerId: string): number[] {
  const returnedIndices: number[] = [];
  const nextOwnership: GameState['ownership'] = {};
  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    const idx = Number(idxStr);
    if (prop.ownerId !== playerId) {
      nextOwnership[idx] = prop;
      continue;
    }
    const tile = state.edition.tiles[idx];
    if (tile?.type === 'city') {
      if (prop.hasPalace) {
        if (state.settings.limitedBuildings) state.bank.palaces += 1;
      } else if (prop.houses > 0) {
        if (state.settings.limitedBuildings) state.bank.homestays += prop.houses;
      }
    }
    returnedIndices.push(idx);
  }
  state.ownership = nextOwnership;
  return returnedIndices.sort((a, b) => a - b);
}

export function handleDeclareBankruptcy(
  state: GameState,
  playerId: string,
  events: GameEvent[],
): ResumeAfterDebt | null {
  if (state.phase === 'GAME_OVER') {
    throw new EngineError('GAME_OVER', 'The game has already ended.');
  }

  const player = assertActivePlayer(state, playerId);
  const currentId = getCurrentPlayerId(state);
  const wasCurrentPlayer = playerId === currentId;

  const pendingDebt = state.pendingDebt;
  const activeOwnDebt =
    state.phase === 'AWAIT_DEBT_RESOLUTION' &&
    pendingDebt !== null &&
    pendingDebt.debtorId === playerId
      ? pendingDebt
      : null;

  if (!activeOwnDebt) {
    if (!wasCurrentPlayer || (state.phase !== 'AWAIT_ROLL' && state.phase !== 'AWAIT_END_TURN')) {
      throw new EngineError(
        'INVALID_PHASE',
        'You can only declare bankruptcy during your turn or to settle debt.',
      );
    }
  }

  const creditorId = activeOwnDebt ? activeOwnDebt.creditorId : null;
  const splitCreditorIds = activeOwnDebt ? activeOwnDebt.splitCreditorIds : undefined;
  const followUpQueue = activeOwnDebt ? activeOwnDebt.followUpQueue : undefined;
  const resumeAfterDebt: ResumeAfterDebt = wasCurrentPlayer
    ? { type: 'START_TURN' }
    : activeOwnDebt
      ? activeOwnDebt.resumeAfterDebt
      : { type: 'NONE' };

  state.pendingDebt = null;
  state.pendingBuyTileIndex = null;
  cancelTradesForPlayer(state, playerId, events);

  // Liquidate buildings first so bank pool counts are preserved
  liquidateAllBuildings(state, playerId);
  player.bankrupt = true;

  events.push({ type: 'PLAYER_BANKRUPT', playerId, creditorId });

  const creditor = creditorId !== null ? state.players[creditorId] : undefined;
  if (creditor && !creditor.bankrupt) {
    creditor.cash += player.cash;
    creditor.getOutCards += player.getOutCards;
    player.cash = 0;
    player.getOutCards = 0;

    let mortgageFeeDue = 0;
    for (const [idxStr, prop] of Object.entries(state.ownership)) {
      if (prop.ownerId !== playerId) continue;
      prop.ownerId = creditor.id;
      if (prop.mortgaged) {
        const tile = state.edition.tiles[Number(idxStr)];
        if (tile?.price !== undefined) {
          const mortgageVal = Math.floor(tile.price * 0.5);
          mortgageFeeDue += Math.ceil(mortgageVal * MORTGAGE_INTEREST_RATE);
        }
      }
    }

    if (checkWinByLastStanding(state, events)) {
      return null;
    }

    if (wasCurrentPlayer && rotateTurnPointer(state, events)) {
      return null;
    }

    if (mortgageFeeDue > 0) {
      if (creditor.cash >= mortgageFeeDue) {
        creditor.cash -= mortgageFeeDue;
      } else {
        // Creditor must raise funds to cover the 10% mortgage transfer fee
        state.pendingDebt = {
          debtorId: creditor.id,
          creditorId: null,
          amount: mortgageFeeDue,
          reason: '10% mortgage transfer fee from bankrupt player',
          followUpQueue,
          resumeAfterDebt,
        };
        state.phase = 'AWAIT_DEBT_RESOLUTION';
        events.push({
          type: 'DEBT_INCURRED',
          debtorId: creditor.id,
          creditorId: null,
          amount: mortgageFeeDue,
        });
        return null;
      }
    }
  } else {
    // Bankrupt to bank (or multi-creditor PAY_ALL)
    if (splitCreditorIds && splitCreditorIds.length > 0) {
      const activeCreditors = splitCreditorIds.filter((id) => !state.players[id]?.bankrupt);
      const share =
        activeCreditors.length > 0 ? Math.floor(player.cash / activeCreditors.length) : 0;
      for (const cid of activeCreditors) {
        const c = state.players[cid];
        if (c) c.cash += share;
      }
    }
    player.cash = 0;
    player.getOutCards = 0;

    const returned = returnPropertiesToBank(state, playerId);
    if (checkWinByLastStanding(state, events)) {
      return null;
    }

    if (wasCurrentPlayer && rotateTurnPointer(state, events)) {
      return null;
    }

    if (returned.length > 0) {
      startAuction(state, returned, postMovementPhase(state), events, wasCurrentPlayer);
      return null;
    }
  }

  // If there were follow-up COLLECT_FROM_ALL debtors, process them
  if (followUpQueue && followUpQueue.length > 0) {
    const res = processFollowUpQueue(state, followUpQueue, resumeAfterDebt, events);
    if (res === null) return null;
  }

  if (wasCurrentPlayer) {
    state.phase = 'AWAIT_ROLL';
    events.push({
      type: 'TURN_STARTED',
      playerId: getCurrentPlayerId(state),
      roundNumber: state.roundNumber,
    });
    return null;
  }

  state.phase = postMovementPhase(state);
  return null;
}
