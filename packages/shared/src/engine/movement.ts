import { BOARD_TILE_COUNT, START_LANDING_BONUS, TIMEOUT_TILE_INDEX } from '../constants.js';
import { rollTwoDice, shuffleWithSeed } from '../rng.js';
import type { CardDefinition } from '../schemas/edition.js';
import {
  EngineError,
  type GameEvent,
  type GameState,
  type PlayerState,
  type QueuedDebtItem,
  type ResumeAfterDebt,
} from '../types/game.js';
import { incurOrPayDebt } from './debt.js';
import { getActivePlayerIds, getTile, normalizeTileIndex, postMovementPhase } from './helpers.js';
import { calculateRent } from './rent.js';

export function sendPlayerToTimeout(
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

export function movePlayerAndResolve(
  state: GameState,
  player: PlayerState,
  steps: number,
  diceTotal: number,
  events: GameEvent[],
): void {
  const from = player.position;
  const rawDest = from + steps;
  const to = normalizeTileIndex(rawDest);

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

function moveForwardToTile(
  state: GameState,
  player: PlayerState,
  targetIndex: number,
  collectStart: boolean,
  diceTotal: number,
  events: GameEvent[],
  rentOverride?: { airportMultiplier?: number; utilityDiceMultiplier?: number },
): void {
  const from = player.position;
  const steps = (targetIndex - from + BOARD_TILE_COUNT) % BOARD_TILE_COUNT;
  const passedStart =
    collectStart && state.settings.startSalary > 0 && (targetIndex === 0 || targetIndex < from);

  if (passedStart) {
    player.cash += state.settings.startSalary;
    events.push({
      type: 'PASSED_START',
      playerId: player.id,
      amount: state.settings.startSalary,
    });
  }

  player.position = targetIndex;
  state.tileLandCounts[targetIndex] = (state.tileLandCounts[targetIndex] ?? 0) + 1;
  events.push({
    type: 'PLAYER_MOVED',
    playerId: player.id,
    from,
    to: targetIndex,
    steps,
  });

  resolveLanding(state, player, targetIndex, diceTotal, events, rentOverride);
}

function findNearestTileOfType(
  state: GameState,
  fromIndex: number,
  type: 'airport' | 'utility',
): number {
  for (let offset = 1; offset <= BOARD_TILE_COUNT; offset++) {
    const idx = normalizeTileIndex(fromIndex + offset);
    if (state.edition.tiles[idx]?.type === type) {
      return idx;
    }
  }
  return fromIndex;
}

function drawCard(state: GameState, deck: 'surprise' | 'lucky_bag'): CardDefinition | null {
  const cards = deck === 'surprise' ? state.edition.surpriseCards : state.edition.luckyBagCards;
  if (cards.length === 0) return null;

  let order = deck === 'surprise' ? state.decks.surpriseOrder : state.decks.luckyBagOrder;
  let cursor = deck === 'surprise' ? state.decks.surpriseCursor : state.decks.luckyBagCursor;

  if (order.length === 0 || cursor >= order.length) {
    const shuffled = shuffleWithSeed(
      cards.map((c) => c.id),
      state.rngState,
    );
    order = shuffled.shuffled;
    state.rngState = shuffled.nextState;
    cursor = 0;
  }

  const cardId = order[cursor];
  cursor += 1;

  if (deck === 'surprise') {
    state.decks.surpriseOrder = order;
    state.decks.surpriseCursor = cursor;
  } else {
    state.decks.luckyBagOrder = order;
    state.decks.luckyBagCursor = cursor;
  }

  return cards.find((c) => c.id === cardId) ?? null;
}

function applyCardEffect(
  state: GameState,
  player: PlayerState,
  card: CardDefinition,
  diceTotal: number,
  events: GameEvent[],
): void {
  const eff = card.effect;

  switch (eff.type) {
    case 'GAIN': {
      player.cash += eff.amount;
      state.phase = postMovementPhase(state);
      return;
    }

    case 'LOSE': {
      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: null,
          amount: eff.amount,
          reason: card.title,
          depositToHolidayPot: true,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        },
        events,
      );
      if (res !== null) state.phase = postMovementPhase(state);
      return;
    }

    case 'MOVE_TO': {
      moveForwardToTile(state, player, eff.tileIndex, eff.collectStart, diceTotal, events);
      return;
    }

    case 'MOVE_BACK': {
      const from = player.position;
      const to = normalizeTileIndex(from - eff.steps);
      player.position = to;
      state.tileLandCounts[to] = (state.tileLandCounts[to] ?? 0) + 1;
      events.push({ type: 'PLAYER_MOVED', playerId: player.id, from, to, steps: -eff.steps });
      resolveLanding(state, player, to, diceTotal, events);
      return;
    }

    case 'GO_TO_TIMEOUT': {
      sendPlayerToTimeout(state, player, 'CARD', events);
      return;
    }

    case 'JAIL_FREE': {
      player.getOutCards += 1;
      state.phase = postMovementPhase(state);
      return;
    }

    case 'COLLECT_FROM_ALL': {
      const opponents = getActivePlayerIds(state).filter((id) => id !== player.id);
      if (opponents.length === 0) {
        state.phase = postMovementPhase(state);
        return;
      }

      const shortfalls: QueuedDebtItem[] = [];
      for (const oppId of opponents) {
        const opp = state.players[oppId];
        if (!opp) continue;
        if (opp.cash >= eff.amount) {
          opp.cash -= eff.amount;
          player.cash += eff.amount;
        } else {
          shortfalls.push({
            debtorId: opp.id,
            creditorId: player.id,
            amount: eff.amount,
            reason: card.title,
          });
        }
      }

      if (shortfalls.length > 0) {
        const first = shortfalls.shift();
        if (first) {
          incurOrPayDebt(
            state,
            {
              debtorId: first.debtorId,
              creditorId: first.creditorId,
              amount: first.amount,
              reason: first.reason,
              followUpQueue: shortfalls,
              resumeAfterDebt: { type: 'CONTINUE_TURN' },
            },
            events,
          );
          return;
        }
      }

      state.phase = postMovementPhase(state);
      return;
    }

    case 'PAY_ALL': {
      const opponents = getActivePlayerIds(state).filter((id) => id !== player.id);
      if (opponents.length === 0) {
        state.phase = postMovementPhase(state);
        return;
      }
      const total = eff.amount * opponents.length;
      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: null,
          amount: total,
          reason: card.title,
          splitCreditorIds: opponents,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        },
        events,
      );
      if (res !== null) state.phase = postMovementPhase(state);
      return;
    }

    case 'REPAIRS': {
      let homestays = 0;
      let palaces = 0;
      for (const prop of Object.values(state.ownership)) {
        if (prop.ownerId !== player.id) continue;
        if (prop.hasPalace) palaces += 1;
        else homestays += prop.houses;
      }
      const total = homestays * eff.perHomestay + palaces * eff.perPalace;
      if (total <= 0) {
        state.phase = postMovementPhase(state);
        return;
      }
      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: null,
          amount: total,
          reason: card.title,
          depositToHolidayPot: true,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        },
        events,
      );
      if (res !== null) state.phase = postMovementPhase(state);
      return;
    }

    case 'NEAREST_AIRPORT': {
      const target = findNearestTileOfType(state, player.position, 'airport');
      moveForwardToTile(state, player, target, true, diceTotal, events, {
        airportMultiplier: eff.rentMultiplier,
      });
      return;
    }

    case 'NEAREST_UTILITY': {
      const target = findNearestTileOfType(state, player.position, 'utility');
      moveForwardToTile(state, player, target, true, diceTotal, events, {
        utilityDiceMultiplier: eff.diceMultiplier,
      });
      return;
    }
  }
}

export function resolveLanding(
  state: GameState,
  player: PlayerState,
  tileIndex: number,
  diceTotal: number,
  events: GameEvent[],
  rentOverride?: { airportMultiplier?: number; utilityDiceMultiplier?: number },
): void {
  const tile = getTile(state, tileIndex);

  switch (tile.type) {
    case 'start': {
      player.cash += START_LANDING_BONUS;
      events.push({
        type: 'LANDED_ON_START',
        playerId: player.id,
        amount: START_LANDING_BONUS,
      });
      state.phase = postMovementPhase(state);
      return;
    }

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
      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: null,
          amount: taxAmount,
          reason: `Tax: ${tile.name}`,
          depositToHolidayPot: true,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        },
        events,
      );
      if (res !== null) {
        events.push({ type: 'TAX_PAID', playerId: player.id, tileIndex, amount: taxAmount });
        state.phase = postMovementPhase(state);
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

      let rent = 0;
      if (prop.mortgaged || (state.settings.noRentInTimeout && owner.inTimeout)) {
        rent = 0;
      } else if (tile.type === 'utility' && rentOverride?.utilityDiceMultiplier !== undefined) {
        const rolled = rollTwoDice(state.rngState);
        state.rngState = rolled.nextState;
        const utilRollTotal = rolled.dice[0] + rolled.dice[1];
        events.push({
          type: 'DICE_ROLLED',
          playerId: player.id,
          dice: rolled.dice,
          isDoubles: rolled.dice[0] === rolled.dice[1],
        });
        rent = utilRollTotal * rentOverride.utilityDiceMultiplier;
      } else {
        rent = calculateRent({
          tile,
          tiles: state.edition.tiles,
          ownership: state.ownership,
          owner,
          settings: state.settings,
          diceTotal,
        });
        if (tile.type === 'airport' && rentOverride?.airportMultiplier !== undefined) {
          rent *= rentOverride.airportMultiplier;
        }
      }

      if (rent <= 0) {
        state.phase = postMovementPhase(state);
        return;
      }

      const res = incurOrPayDebt(
        state,
        {
          debtorId: player.id,
          creditorId: owner.id,
          amount: rent,
          reason: `Rent at ${tile.name}`,
          resumeAfterDebt: { type: 'CONTINUE_TURN' },
        },
        events,
      );
      if (res !== null) {
        events.push({
          type: 'RENT_PAID',
          fromPlayerId: player.id,
          toPlayerId: owner.id,
          tileIndex,
          amount: rent,
        });
        state.phase = postMovementPhase(state);
      }
      return;
    }

    case 'surprise':
    case 'lucky_bag': {
      events.push({
        type: 'CARD_SPACE_LANDED',
        playerId: player.id,
        deck: tile.type,
        tileIndex,
      });
      const card = drawCard(state, tile.type);
      if (!card) {
        state.phase = postMovementPhase(state);
        return;
      }
      events.push({
        type: 'CARD_DRAWN',
        playerId: player.id,
        deck: tile.type,
        cardId: card.id,
        title: card.title,
        description: card.description,
      });
      applyCardEffect(state, player, card, diceTotal, events);
      return;
    }
  }
}

export function resumeAfterDebtSettled(
  state: GameState,
  resume: ResumeAfterDebt,
  events: GameEvent[],
): void {
  if (state.phase === 'GAME_OVER') return;

  switch (resume.type) {
    case 'MOVE_AFTER_TIMEOUT': {
      const currentId = state.turnOrder[state.turnIndex];
      const player = currentId !== undefined ? state.players[currentId] : undefined;
      if (!player || player.bankrupt) {
        throw new EngineError('INVALID_PLAYER', 'Cannot move bankrupt player.');
      }
      player.inTimeout = false;
      player.timeoutAttempts = 0;
      state.consecutiveDoubles = 0;
      state.canRollAgain = false;
      events.push({
        type: 'EXITED_TIMEOUT',
        playerId: player.id,
        reason: 'THIRD_ATTEMPT_FINE',
      });
      movePlayerAndResolve(state, player, resume.steps, resume.steps, events);
      return;
    }
    case 'START_TURN': {
      const currentId = state.turnOrder[state.turnIndex];
      state.phase = 'AWAIT_ROLL';
      if (currentId !== undefined) {
        events.push({
          type: 'TURN_STARTED',
          playerId: currentId,
          roundNumber: state.roundNumber,
        });
      }
      return;
    }
    case 'CONTINUE_TURN':
    case 'NONE': {
      state.phase = postMovementPhase(state);
      return;
    }
  }
}
