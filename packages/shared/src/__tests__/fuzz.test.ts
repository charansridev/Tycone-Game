import { describe, expect, it } from 'vitest';
import {
  BUILTIN_EDITIONS,
  DEFAULT_HOMESTAY_SUPPLY,
  DEFAULT_PALACE_SUPPLY,
  MIX_IT_UP_EDITION_ID,
  chooseBotAction,
  createInitialGameState,
  getCurrentPlayerId,
  reduce,
  type BotDifficulty,
  type GameState,
} from '../index.js';

function assertInvariant(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(`Invariant failed: ${message}`);
  }
}

function assertInvariants(state: GameState): void {
  assertInvariant(state.bank.homestays >= 0, 'negative bank homestays');
  assertInvariant(state.bank.palaces >= 0, 'negative bank palaces');

  let totalHouses = 0;
  let totalPalaces = 0;

  for (const [idxStr, prop] of Object.entries(state.ownership)) {
    const idx = Number(idxStr);
    const tile = state.edition.tiles[idx];
    assertInvariant(tile !== undefined, `missing tile ${idx}`);
    const owner = state.players[prop.ownerId];
    assertInvariant(owner !== undefined && !owner.bankrupt, `invalid owner ${prop.ownerId}`);
    assertInvariant(prop.houses >= 0 && prop.houses <= 4, `invalid houses ${prop.houses}`);
    if (prop.hasPalace) {
      assertInvariant(prop.houses === 0, 'palace with houses');
      totalPalaces += 1;
    } else {
      totalHouses += prop.houses;
    }
  }

  if (state.settings.limitedBuildings) {
    assertInvariant(
      state.bank.homestays + totalHouses === DEFAULT_HOMESTAY_SUPPLY,
      'homestay conservation violated',
    );
    assertInvariant(
      state.bank.palaces + totalPalaces === DEFAULT_PALACE_SUPPLY,
      'palace conservation violated',
    );
  }

  for (const p of Object.values(state.players)) {
    assertInvariant(p.cash >= 0, `negative cash for ${p.id}: ${p.cash}`);
    assertInvariant(Number.isInteger(p.cash), `non-integer cash for ${p.id}`);
    assertInvariant(p.position >= 0 && p.position < 40, `invalid position for ${p.id}`);
  }

  if (state.phase !== 'GAME_OVER') {
    const curr = getCurrentPlayerId(state);
    assertInvariant(state.players[curr]?.bankrupt === false, 'current player is bankrupt');
  } else {
    assertInvariant(state.winnerId !== null, 'GAME_OVER without winnerId');
    if (state.winnerId) {
      assertInvariant(state.players[state.winnerId]?.bankrupt === false, 'winner is bankrupt');
    }
  }
}

describe('property-based fuzz test (1,000 bot-vs-bot games)', () => {
  it('conserves assets/invariants across 1,000 seeded games across all editions and terminates cleanly', () => {
    const difficulties: BotDifficulty[] = ['easy', 'medium', 'hard'];
    const editionIds = [...BUILTIN_EDITIONS.map((e) => e.id), MIX_IT_UP_EDITION_ID];

    for (let gameIdx = 0; gameIdx < 1000; gameIdx++) {
      const seed = 10000 + gameIdx * 7919;
      const playerCount = 2 + (gameIdx % 3); // 2, 3, or 4 players
      const players = Array.from({ length: playerCount }, (_, i) => ({
        id: `b${i + 1}`,
        name: `Bot ${i + 1}`,
        isBot: true,
        botDifficulty: difficulties[(gameIdx + i) % difficulties.length],
      }));

      let state = createInitialGameState({
        gameId: `fuzz-${gameIdx}`,
        seed,
        players,
        settings: {
          editionId: editionIds[gameIdx % editionIds.length] ?? 'world-tour',
          roundLimit: 40,
          vacationCash: gameIdx % 5 === 0,
          auctionUnbought: gameIdx % 4 !== 0,
          evenBuild: gameIdx % 7 !== 0,
        },
      });

      assertInvariants(state);

      let steps = 0;
      const maxSteps = 2500;
      while (state.phase !== 'GAME_OVER' && steps < maxSteps) {
        steps += 1;
        let acted = false;

        if (state.phase === 'AWAIT_DEBT_RESOLUTION' && state.pendingDebt) {
          const action = chooseBotAction(state, state.pendingDebt.debtorId);
          if (action) {
            state = reduce(state, action).state;
            acted = true;
          }
        } else if (state.phase === 'AUCTION' && state.activeAuction) {
          for (const pid of state.activeAuction.eligiblePlayerIds) {
            const action = chooseBotAction(state, pid);
            if (action) {
              state = reduce(state, action).state;
              acted = true;
              break;
            }
          }
          if (!acted) {
            state = reduce(state, { type: 'RESOLVE_AUCTION_TIMEOUT' }).state;
            acted = true;
          }
        } else {
          const curr = getCurrentPlayerId(state);
          const action = chooseBotAction(state, curr);
          if (action) {
            state = reduce(state, action).state;
            acted = true;
          }
        }

        if (!acted) {
          throw new Error(`Game ${gameIdx} stalled in phase ${state.phase}`);
        }
        assertInvariants(state);
      }

      expect(state.phase).toBe('GAME_OVER');
      expect(state.winnerId).not.toBeNull();
    }
  }, 60000);
});
