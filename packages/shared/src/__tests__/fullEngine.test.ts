import { describe, expect, it } from 'vitest';
import {
  CORE_WORLD_TOUR_EDITION,
  EngineError,
  TIMEOUT_TILE_INDEX,
  createInitialGameState,
  reduce,
  type CardDefinition,
  type Edition,
  type GameState,
  type PlayerState,
} from '../index.js';

function makeGame(
  overrides?: Parameters<typeof createInitialGameState>[0]['settings'],
  playerCount = 3,
  editionOverride?: Edition,
): GameState {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
  }));
  return createInitialGameState({
    gameId: 'full-test',
    seed: 101,
    players,
    settings: {
      randomizePlayerOrder: false,
      ...overrides,
    },
    edition: editionOverride,
  });
}

function getPlayer(state: GameState, id: string): PlayerState {
  const p = state.players[id];
  if (!p) throw new Error(`Missing player ${id}`);
  return p;
}

function singleCardEdition(card: CardDefinition): Edition {
  return {
    ...CORE_WORLD_TOUR_EDITION,
    surpriseCards: card.deck === 'surprise' ? [card] : CORE_WORLD_TOUR_EDITION.surpriseCards,
    luckyBagCards: card.deck === 'lucky_bag' ? [card] : CORE_WORLD_TOUR_EDITION.luckyBagCards,
  };
}

describe('auctions', () => {
  it('runs ascending open bids and awards to last standing bidder when others pass', () => {
    let state = makeGame({ auctionUnbought: true }, 3);
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
    expect(state.phase).toBe('AWAIT_BUY_DECISION');

    state = reduce(state, { type: 'DECLINE_PROPERTY', playerId: 'p1' }).state;
    expect(state.phase).toBe('AUCTION');
    expect(state.activeAuction?.tileIndex).toBe(3);

    // Minimum bid $1
    expect(() => reduce(state, { type: 'PLACE_BID', playerId: 'p2', amount: 0 })).toThrow();
    state = reduce(state, { type: 'PLACE_BID', playerId: 'p2', amount: 15 }).state;
    expect(state.activeAuction?.highestBidderId).toBe('p2');

    // Minimum raise $1
    expect(() => reduce(state, { type: 'PLACE_BID', playerId: 'p3', amount: 15 })).toThrow(
      EngineError,
    );
    state = reduce(state, { type: 'PLACE_BID', playerId: 'p3', amount: 25 }).state;

    // p1 and p2 pass -> p3 wins for $25
    state = reduce(state, { type: 'PASS_AUCTION', playerId: 'p1' }).state;
    expect(state.phase).toBe('AUCTION');
    const finalRes = reduce(state, { type: 'PASS_AUCTION', playerId: 'p2' });
    expect(finalRes.state.phase).toBe('AWAIT_END_TURN');
    expect(finalRes.state.ownership[3]?.ownerId).toBe('p3');
    expect(finalRes.state.players.p3?.cash).toBe(1475);
    expect(
      finalRes.events.some(
        (e) => e.type === 'AUCTION_ENDED' && e.winnerId === 'p3' && e.price === 25,
      ),
    ).toBe(true);
  });

  it('leaves property unowned if all players pass without bidding, and supports timeout resolution', () => {
    let state = makeGame({ auctionUnbought: true }, 2);
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
    state = reduce(state, { type: 'DECLINE_PROPERTY', playerId: 'p1' }).state;
    state = reduce(state, { type: 'PASS_AUCTION', playerId: 'p1' }).state;
    state = reduce(state, { type: 'PASS_AUCTION', playerId: 'p2' }).state;
    expect(state.phase).toBe('AWAIT_END_TURN');
    expect(state.ownership[3]).toBeUndefined();

    // Timeout with highest bidder
    let s2 = makeGame({ auctionUnbought: true }, 2);
    s2 = reduce(s2, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
    s2 = reduce(s2, { type: 'DECLINE_PROPERTY', playerId: 'p1' }).state;
    s2 = reduce(s2, { type: 'PLACE_BID', playerId: 'p2', amount: 40 }).state;
    s2 = reduce(s2, { type: 'RESOLVE_AUCTION_TIMEOUT' }).state;
    expect(s2.ownership[3]?.ownerId).toBe('p2');
    expect(s2.players.p2?.cash).toBe(1460);
  });
});

describe('buildings, even-build, and limited supply', () => {
  it('enforces full set, even-build, even-sell, Grand Palace upgrade, and bank supply', () => {
    let state = makeGame({ evenBuild: true, limitedBuildings: true }, 2);
    // Give p1 Nepal (1, 3)
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };

    // Cannot build on partial set (Vietnam 6 only)
    state.ownership[6] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    expect(() => reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 6 })).toThrow(
      EngineError,
    );

    // Build 1 homestay on tile 1 ($50)
    state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    expect(state.ownership[1]?.houses).toBe(1);
    expect(state.bank.homestays).toBe(31);

    // Even-build forbids building a 2nd on tile 1 before tile 3 has 1
    expect(() => reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 })).toThrow(
      EngineError,
    );

    // Build evenly up to 4 homestays each, then upgrade tile 1 to Grand Palace
    state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 3 }).state;
    for (let lvl = 2; lvl <= 4; lvl++) {
      state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
      state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 3 }).state;
    }
    expect(state.bank.homestays).toBe(24);
    expect(state.ownership[1]?.houses).toBe(4);
    expect(state.ownership[3]?.houses).toBe(4);

    // Upgrade tile 1 to Grand Palace: returns 4 homestays, consumes 1 palace
    state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    expect(state.ownership[1]?.hasPalace).toBe(true);
    expect(state.ownership[1]?.houses).toBe(0);
    expect(state.bank.homestays).toBe(28);
    expect(state.bank.palaces).toBe(11);

    // Even-sell forbids selling from tile 3 (level 4) while tile 1 is level 5
    expect(() => reduce(state, { type: 'SELL_BUILDING', playerId: 'p1', tileIndex: 3 })).toThrow(
      EngineError,
    );

    // Sell Grand Palace on tile 1 -> downgrades to 4 homestays, refunds 50% ($25)
    const cashBeforeSell = getPlayer(state, 'p1').cash;
    state = reduce(state, { type: 'SELL_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    expect(state.ownership[1]?.hasPalace).toBe(false);
    expect(state.ownership[1]?.houses).toBe(4);
    expect(state.bank.palaces).toBe(12);
    expect(state.bank.homestays).toBe(24);
    expect(getPlayer(state, 'p1').cash).toBe(cashBeforeSell + 25);
  });

  it('respects limitedBuildings: false and evenBuild: false toggles', () => {
    let state = makeGame({ evenBuild: false, limitedBuildings: false }, 2);
    state.bank.homestays = 0;
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };

    state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    state = reduce(state, { type: 'BUILD_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    expect(state.ownership[1]?.houses).toBe(2);
    expect(state.bank.homestays).toBe(0);
  });
});

describe('mortgage and unmortgage', () => {
  it('mortgages at 50%, unmortgages with 10% interest, and blocks mortgage when group has buildings', () => {
    let state = makeGame({ mortgageAllowed: true }, 2);
    state.ownership[1] = { ownerId: 'p1', houses: 1, hasPalace: false, mortgaged: false };
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };

    // Blocked while group has buildings
    expect(() =>
      reduce(state, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 3 }),
    ).toThrow(EngineError);

    // Sell building, then mortgage tile 3 ($60 -> +$30)
    state = reduce(state, { type: 'SELL_BUILDING', playerId: 'p1', tileIndex: 1 }).state;
    state = reduce(state, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 3 }).state;
    expect(state.ownership[3]?.mortgaged).toBe(true);
    expect(getPlayer(state, 'p1').cash).toBe(1500 + 25 + 30);

    // Unmortgage ($30 + 10% = $33)
    state = reduce(state, { type: 'UNMORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 3 }).state;
    expect(state.ownership[3]?.mortgaged).toBe(false);
    expect(getPlayer(state, 'p1').cash).toBe(1500 + 25 + 30 - 33);

    // Disabled when mortgageAllowed is false
    const disabled = makeGame({ mortgageAllowed: false }, 2);
    disabled.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    expect(() =>
      reduce(disabled, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 1 }),
    ).toThrow(EngineError);
  });
});

describe('trading', () => {
  it('supports out-of-turn trades, mortgaged property 10% transfer fee, and re-validation on accept', () => {
    let state = makeGame({ tradingAllowed: true }, 3);
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: true }; // $60 -> mort $30 -> 10% fee $3
    state.ownership[6] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    getPlayer(state, 'p2').getOutCards = 1;

    // p2 proposes trade out of turn (it is p1's turn)
    state = reduce(state, {
      type: 'PROPOSE_TRADE',
      playerId: 'p2',
      toPlayerId: 'p1',
      offer: { cash: 100, propertyIndices: [6], getOutCards: 1 },
      request: { cash: 0, propertyIndices: [1], getOutCards: 0 },
    }).state;

    const tradeId = Object.keys(state.pendingTrades)[0];
    expect(tradeId).toBeDefined();

    state = reduce(state, {
      type: 'RESPOND_TRADE',
      playerId: 'p1',
      tradeId: tradeId ?? '',
      decision: 'ACCEPT',
    }).state;

    expect(state.ownership[1]?.ownerId).toBe('p2');
    expect(state.ownership[6]?.ownerId).toBe('p1');
    expect(getPlayer(state, 'p1').cash).toBe(1600);
    expect(getPlayer(state, 'p2').cash).toBe(1500 - 100 - 3);
    expect(getPlayer(state, 'p1').getOutCards).toBe(1);
    expect(getPlayer(state, 'p2').getOutCards).toBe(0);

    // Re-validation at accept time: if proposer spent cash before acceptance, accept fails
    let s2 = makeGame({ tradingAllowed: true }, 2);
    s2.ownership[6] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    s2 = reduce(s2, {
      type: 'PROPOSE_TRADE',
      playerId: 'p1',
      toPlayerId: 'p2',
      offer: { cash: 500, propertyIndices: [], getOutCards: 0 },
      request: { cash: 0, propertyIndices: [6], getOutCards: 0 },
    }).state;
    getPlayer(s2, 'p1').cash = 100;
    const tid2 = Object.keys(s2.pendingTrades)[0] ?? '';
    expect(() =>
      reduce(s2, {
        type: 'RESPOND_TRADE',
        playerId: 'p2',
        tradeId: tid2,
        decision: 'ACCEPT',
      }),
    ).toThrow(EngineError);
  });
});

describe('cards (all 11 effect types + reshuffle)', () => {
  it('handles GAIN, LOSE, MOVE_TO, MOVE_BACK, GO_TO_TIMEOUT, JAIL_FREE', () => {
    const testCases: Array<{
      effect: CardDefinition['effect'];
      verify: (after: GameState) => void;
    }> = [
      {
        effect: { type: 'GAIN', amount: 120 },
        verify: (s) => {
          expect(getPlayer(s, 'p1').cash).toBe(1620);
        },
      },
      {
        effect: { type: 'LOSE', amount: 80 },
        verify: (s) => {
          expect(getPlayer(s, 'p1').cash).toBe(1420);
        },
      },
      {
        effect: { type: 'MOVE_TO', tileIndex: 0, collectStart: true },
        verify: (s) => {
          expect(getPlayer(s, 'p1').position).toBe(0);
          expect(getPlayer(s, 'p1').cash).toBe(1700);
        },
      },
      {
        effect: { type: 'MOVE_BACK', steps: 3 },
        verify: (s) => {
          // From tile 7 back 3 -> tile 4 (Income Tax $200)
          expect(getPlayer(s, 'p1').position).toBe(4);
          expect(getPlayer(s, 'p1').cash).toBe(1300);
        },
      },
      {
        effect: { type: 'GO_TO_TIMEOUT' },
        verify: (s) => {
          expect(getPlayer(s, 'p1').position).toBe(TIMEOUT_TILE_INDEX);
          expect(getPlayer(s, 'p1').inTimeout).toBe(true);
        },
      },
      {
        effect: { type: 'JAIL_FREE' },
        verify: (s) => {
          expect(getPlayer(s, 'p1').getOutCards).toBe(1);
        },
      },
    ];

    for (const tc of testCases) {
      const card: CardDefinition = {
        id: 'test-card',
        deck: 'surprise',
        title: 'Test',
        description: 'Test',
        effect: tc.effect,
      };
      const state = makeGame({}, 2, singleCardEdition(card));
      const res = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 4] }); // tile 7 Surprise
      tc.verify(res.state);
    }
  });

  it('handles COLLECT_FROM_ALL, PAY_ALL, REPAIRS, NEAREST_AIRPORT, NEAREST_UTILITY, and deck reshuffle', () => {
    // COLLECT_FROM_ALL
    const collectEd = singleCardEdition({
      id: 'c-collect',
      deck: 'lucky_bag',
      title: 'Collect',
      description: 'Collect',
      effect: { type: 'COLLECT_FROM_ALL', amount: 50 },
    });
    let s1 = makeGame({}, 3, collectEd);
    s1 = reduce(s1, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 1] }).state; // tile 2 Lucky Bag
    expect(getPlayer(s1, 'p1').cash).toBe(1600);
    expect(getPlayer(s1, 'p2').cash).toBe(1450);
    expect(getPlayer(s1, 'p3').cash).toBe(1450);

    // PAY_ALL
    const payAllEd = singleCardEdition({
      id: 'c-pay',
      deck: 'surprise',
      title: 'Pay All',
      description: 'Pay All',
      effect: { type: 'PAY_ALL', amount: 40 },
    });
    let s2 = makeGame({}, 3, payAllEd);
    s2 = reduce(s2, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 4] }).state;
    expect(getPlayer(s2, 'p1').cash).toBe(1420);
    expect(getPlayer(s2, 'p2').cash).toBe(1540);
    expect(getPlayer(s2, 'p3').cash).toBe(1540);

    // REPAIRS: 2 homestays + 1 palace = 2*25 + 100 = 150
    const repairsEd = singleCardEdition({
      id: 'c-repairs',
      deck: 'surprise',
      title: 'Repairs',
      description: 'Repairs',
      effect: { type: 'REPAIRS', perHomestay: 25, perPalace: 100 },
    });
    let s3 = makeGame({}, 2, repairsEd);
    s3.ownership[1] = { ownerId: 'p1', houses: 2, hasPalace: false, mortgaged: false };
    s3.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: true, mortgaged: false };
    s3 = reduce(s3, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 4] }).state;
    expect(getPlayer(s3, 'p1').cash).toBe(1350);

    // NEAREST_AIRPORT (from tile 7 -> tile 15; owned by p2 who owns 2 airports -> base $50 * 2 = $100)
    const airEd = singleCardEdition({
      id: 'c-air',
      deck: 'surprise',
      title: 'Airport',
      description: 'Airport',
      effect: { type: 'NEAREST_AIRPORT', rentMultiplier: 2 },
    });
    let s4 = makeGame({}, 2, airEd);
    s4.ownership[15] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    s4.ownership[25] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    s4 = reduce(s4, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 4] }).state;
    expect(getPlayer(s4, 'p1').position).toBe(15);
    expect(getPlayer(s4, 'p1').cash).toBe(1400);
    expect(getPlayer(s4, 'p2').cash).toBe(1600);

    // NEAREST_UTILITY (from tile 7 -> tile 12; owned by p2 -> rolls 2 dice and pays 10x)
    const utilEd = singleCardEdition({
      id: 'c-util',
      deck: 'surprise',
      title: 'Util',
      description: 'Util',
      effect: { type: 'NEAREST_UTILITY', diceMultiplier: 10 },
    });
    const s5 = makeGame({}, 2, utilEd);
    s5.ownership[12] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    const r5 = reduce(s5, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 4] });
    expect(getPlayer(r5.state, 'p1').position).toBe(12);
    const paid = 1500 - getPlayer(r5.state, 'p1').cash;
    expect(paid).toBeGreaterThanOrEqual(20);
    expect(paid).toBeLessThanOrEqual(120);
    expect(paid % 10).toBe(0);

    // Deck reshuffle when exhausted
    let s6 = makeGame({}, 2, collectEd);
    s6.decks.luckyBagCursor = s6.decks.luckyBagOrder.length;
    s6 = reduce(s6, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 1] }).state;
    expect(s6.decks.luckyBagCursor).toBe(1);
    expect(getPlayer(s6, 'p1').cash).toBe(1550);
  });
});

describe('debt and bankruptcy', () => {
  it('resolves debt by mortgaging or selling buildings, then automatically settles', () => {
    let state = makeGame({}, 2);
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false }; // mort $30
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false }; // mort $30
    state.ownership[39] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false }; // Dubai rent $30
    getPlayer(state, 'p1').cash = 10;
    getPlayer(state, 'p1').position = 37;

    // Lands on Dubai (39), owes $30 -> enters AWAIT_DEBT_RESOLUTION
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 1] }).state;
    expect(state.phase).toBe('AWAIT_DEBT_RESOLUTION');
    expect(state.pendingDebt?.debtorId).toBe('p1');

    // Mortgage tile 1 (+$30 -> cash $40 >= $30) -> auto-settles debt, resumes AWAIT_ROLL (was doubles!)
    state = reduce(state, { type: 'MORTGAGE_PROPERTY', playerId: 'p1', tileIndex: 1 }).state;
    expect(state.pendingDebt).toBeNull();
    expect(state.phase).toBe('AWAIT_ROLL');
    expect(getPlayer(state, 'p1').cash).toBe(10);
    expect(getPlayer(state, 'p2').cash).toBe(1530);
  });

  it('handles bankruptcy to a player creditor and last-player-standing win', () => {
    let state = makeGame({}, 3);
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: true }; // $3 fee
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[39] = { ownerId: 'p2', houses: 0, hasPalace: false, mortgaged: false };
    getPlayer(state, 'p1').cash = 5;
    getPlayer(state, 'p1').getOutCards = 1;
    getPlayer(state, 'p1').position = 37;

    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 1] }).state;
    expect(state.phase).toBe('AWAIT_DEBT_RESOLUTION');

    const res = reduce(state, { type: 'DECLARE_BANKRUPTCY', playerId: 'p1' });
    state = res.state;
    expect(getPlayer(state, 'p1').bankrupt).toBe(true);
    expect(state.ownership[1]?.ownerId).toBe('p2');
    expect(state.ownership[3]?.ownerId).toBe('p2');
    expect(getPlayer(state, 'p2').getOutCards).toBe(1);
    // p2 received p1's $5 and paid $3 mortgage transfer fee
    expect(getPlayer(state, 'p2').cash).toBe(1502);
    expect(state.phase).toBe('AWAIT_ROLL');
    expect(state.turnOrder[state.turnIndex]).toBe('p2');

    // Now p3 goes bankrupt to p2 -> p2 wins LAST_PLAYER_STANDING
    state.turnIndex = 2; // p3
    const winRes = reduce(state, { type: 'DECLARE_BANKRUPTCY', playerId: 'p3' });
    expect(winRes.state.phase).toBe('GAME_OVER');
    expect(winRes.state.winnerId).toBe('p2');
    expect(winRes.state.winReason).toBe('LAST_PLAYER_STANDING');
  });

  it('handles bankruptcy to the bank by stripping buildings and auctioning returned properties', () => {
    let state = makeGame({}, 3);
    state.ownership[1] = { ownerId: 'p1', houses: 2, hasPalace: false, mortgaged: false };
    state.ownership[3] = { ownerId: 'p1', houses: 2, hasPalace: false, mortgaged: false };
    state.bank.homestays = 28;
    getPlayer(state, 'p1').cash = 20;
    getPlayer(state, 'p1').position = 1;

    // Income Tax $200 -> cash $20 + building sell $100 = $120 < $200 -> still short!
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state; // tile 4 Income Tax
    expect(state.phase).toBe('AWAIT_DEBT_RESOLUTION');

    state = reduce(state, { type: 'DECLARE_BANKRUPTCY', playerId: 'p1' }).state;
    expect(getPlayer(state, 'p1').bankrupt).toBe(true);
    expect(state.bank.homestays).toBe(32);
    expect(state.ownership[1]).toBeUndefined();
    expect(state.ownership[3]).toBeUndefined();
    // Immediately starts auction for tile 1 with tile 3 queued
    expect(state.phase).toBe('AUCTION');
    expect(state.activeAuction?.tileIndex).toBe(1);
    expect(state.activeAuction?.queueTileIndices).toEqual([3]);

    // p2 wins tile 1, then p3 wins tile 3, then advances to p2's turn
    state = reduce(state, { type: 'PLACE_BID', playerId: 'p2', amount: 30 }).state;
    state = reduce(state, { type: 'PASS_AUCTION', playerId: 'p3' }).state;
    expect(state.phase).toBe('AUCTION');
    expect(state.activeAuction?.tileIndex).toBe(3);

    state = reduce(state, { type: 'PLACE_BID', playerId: 'p3', amount: 40 }).state;
    state = reduce(state, { type: 'PASS_AUCTION', playerId: 'p2' }).state;
    expect(state.phase).toBe('AWAIT_ROLL');
    expect(state.turnOrder[state.turnIndex]).toBe('p2');
    expect(state.ownership[1]?.ownerId).toBe('p2');
    expect(state.ownership[3]?.ownerId).toBe('p3');
  });
});
