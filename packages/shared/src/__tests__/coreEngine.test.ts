import { describe, expect, it } from 'vitest';
import {
  BOARD_TILE_COUNT,
  CORE_WORLD_TOUR_EDITION,
  EngineError,
  TIMEOUT_TILE_INDEX,
  createInitialGameState,
  deriveRentTable,
  reduce,
  type GameState,
  type PlayerState,
} from '../index.js';

function makeGame(
  overrides?: Parameters<typeof createInitialGameState>[0]['settings'],
  playerCount = 2,
): GameState {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
  }));
  return createInitialGameState({
    gameId: 'test-game',
    seed: 42,
    players,
    settings: {
      randomizePlayerOrder: false,
      ...overrides,
    },
  });
}

function getPlayer(state: GameState, id: string): PlayerState {
  const player = state.players[id];
  if (!player) throw new Error(`Missing player ${id}`);
  return player;
}

describe('board and setup', () => {
  it('has 40 valid tiles with expected distribution', () => {
    const tiles = CORE_WORLD_TOUR_EDITION.tiles;
    expect(tiles).toHaveLength(BOARD_TILE_COUNT);
    expect(tiles.filter((t) => t.type === 'city')).toHaveLength(22);
    expect(tiles.filter((t) => t.type === 'airport')).toHaveLength(4);
    expect(tiles.filter((t) => t.type === 'utility')).toHaveLength(2);
    expect(tiles.filter((t) => t.type === 'tax')).toHaveLength(2);
    expect(tiles.filter((t) => t.type === 'surprise')).toHaveLength(3);
    expect(tiles.filter((t) => t.type === 'lucky_bag')).toHaveLength(3);
    expect(tiles.map((t) => t.index)).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });

  it('derives strictly increasing rent tables', () => {
    for (const price of [60, 100, 140, 180, 220, 260, 320, 400]) {
      const table = deriveRentTable(price);
      for (let i = 1; i < table.length; i++) {
        const prev = table[i - 1];
        const curr = table[i];
        expect(prev).toBeDefined();
        expect(curr).toBeDefined();
        if (prev !== undefined && curr !== undefined) {
          expect(curr).toBeGreaterThan(prev);
        }
      }
    }
  });

  it('initializes player cash, order, and rejects invalid player counts', () => {
    const s = makeGame({ startingCash: 2000 }, 3);
    expect(s.turnOrder).toEqual(['p1', 'p2', 'p3']);
    expect(s.players.p1?.cash).toBe(2000);
    expect(s.players.p2?.position).toBe(0);

    expect(() =>
      createInitialGameState({
        gameId: 'bad',
        seed: 1,
        players: [{ id: 'only', name: 'Solo' }],
      }),
    ).toThrow(EngineError);
  });

  it('randomizes player order deterministically when enabled', () => {
    const players = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
      { id: 'd', name: 'D' },
    ];
    const g1 = createInitialGameState({
      gameId: 'g1',
      seed: 777,
      players,
      settings: { randomizePlayerOrder: true },
    });
    const g2 = createInitialGameState({
      gameId: 'g2',
      seed: 777,
      players,
      settings: { randomizePlayerOrder: true },
    });
    expect(g1.turnOrder).toEqual(g2.turnOrder);
  });
});

describe('movement, Start salary, and turn enforcement', () => {
  it('moves clockwise and pays Start salary when passing or landing on Start', () => {
    let state = makeGame({ startSalary: 200 });
    getPlayer(state, 'p1').position = 36;

    const r1 = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [2, 3] });
    state = r1.state;
    expect(state.players.p1?.position).toBe(1);
    expect(state.players.p1?.cash).toBe(1700);
    expect(r1.events.some((e) => e.type === 'PASSED_START' && e.amount === 200)).toBe(true);
    expect(r1.events.some((e) => e.type === 'LANDED_ON_START')).toBe(false);

    // Landing directly on Start from 35 + 5 = 40 -> 0 awards startSalary + extra 100
    state = makeGame({ startSalary: 250 });
    getPlayer(state, 'p1').position = 35;
    const r2 = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [2, 3] });
    expect(r2.state.players.p1?.position).toBe(0);
    expect(r2.state.players.p1?.cash).toBe(1500 + 250 + 100);
    expect(r2.events.some((e) => e.type === 'PASSED_START' && e.amount === 250)).toBe(true);
    expect(r2.events.some((e) => e.type === 'LANDED_ON_START' && e.amount === 100)).toBe(true);
    expect(r2.state.phase).toBe('AWAIT_END_TURN');
  });

  it('rejects actions from non-current players', () => {
    const state = makeGame();
    expect(() => reduce(state, { type: 'ROLL_DICE', playerId: 'p2' })).toThrow(EngineError);
  });
});

describe('doubles and Time-Out rules', () => {
  it('grants another roll on doubles and sends to Time-Out on 3rd consecutive doubles', () => {
    let state = makeGame();

    // 1st double: 1+1 -> tile 2 (Lucky Bag) -> AWAIT_ROLL
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 1] }).state;
    expect(state.players.p1?.position).toBe(2);
    expect(state.phase).toBe('AWAIT_ROLL');
    expect(state.consecutiveDoubles).toBe(1);

    // 2nd double: 2+2 -> tile 6 (Hanoi) -> AWAIT_BUY_DECISION -> buy -> AWAIT_ROLL
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [2, 2] }).state;
    expect(state.phase).toBe('AWAIT_BUY_DECISION');
    state = reduce(state, { type: 'BUY_PROPERTY', playerId: 'p1' }).state;
    expect(state.phase).toBe('AWAIT_ROLL');
    expect(state.consecutiveDoubles).toBe(2);

    // 3rd double: immediately Time-Out without moving or Start bonus
    getPlayer(state, 'p1').position = 38;
    const cashBefore = getPlayer(state, 'p1').cash;
    const r3 = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 3] });
    expect(r3.state.players.p1?.position).toBe(TIMEOUT_TILE_INDEX);
    expect(r3.state.players.p1?.inTimeout).toBe(true);
    expect(r3.state.players.p1?.cash).toBe(cashBefore);
    expect(r3.state.phase).toBe('AWAIT_END_TURN');
    expect(
      r3.events.some((e) => e.type === 'SENT_TO_TIMEOUT' && e.reason === 'THREE_DOUBLES'),
    ).toBe(true);
  });

  it('sends player to Time-Out when landing on Go To Time-Out even on doubles', () => {
    let state = makeGame();
    getPlayer(state, 'p1').position = 24;
    const res = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 3] });
    state = res.state;
    expect(state.players.p1?.position).toBe(TIMEOUT_TILE_INDEX);
    expect(state.players.p1?.inTimeout).toBe(true);
    expect(state.phase).toBe('AWAIT_END_TURN');
    expect(state.canRollAgain).toBe(false);
  });

  it('allows paying $50 fine or using get-out card before rolling or at end of turn', () => {
    let state = makeGame({ auctionUnbought: false });
    getPlayer(state, 'p1').inTimeout = true;
    getPlayer(state, 'p1').position = TIMEOUT_TILE_INDEX;

    state = reduce(state, { type: 'PAY_TIMEOUT_FINE', playerId: 'p1' }).state;
    expect(state.players.p1?.inTimeout).toBe(false);
    expect(state.players.p1?.cash).toBe(1450);
    expect(state.phase).toBe('AWAIT_ROLL');

    // Player who paid fine can immediately roll normally and move out of tile 10
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
    expect(state.players.p1?.position).toBe(13);

    // Player who just landed on Go To Time-Out (AWAIT_END_TURN) can pay $50 immediately
    state = makeGame({ auctionUnbought: false });
    getPlayer(state, 'p1').position = 24;
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [3, 3] }).state;
    expect(state.players.p1?.inTimeout).toBe(true);
    expect(state.phase).toBe('AWAIT_END_TURN');

    state = reduce(state, { type: 'PAY_TIMEOUT_FINE', playerId: 'p1' }).state;
    expect(state.players.p1?.inTimeout).toBe(false);
    expect(state.players.p1?.cash).toBe(1450);
    expect(state.phase).toBe('AWAIT_END_TURN');

    // Card exit
    state = makeGame();
    getPlayer(state, 'p1').inTimeout = true;
    getPlayer(state, 'p1').position = TIMEOUT_TILE_INDEX;
    getPlayer(state, 'p1').getOutCards = 1;
    state = reduce(state, { type: 'USE_TIMEOUT_CARD', playerId: 'p1' }).state;
    expect(state.players.p1?.inTimeout).toBe(false);
    expect(state.players.p1?.getOutCards).toBe(0);
    expect(state.phase).toBe('AWAIT_ROLL');
  });

  it('exits Time-Out on doubles without extra roll, or after 3 failed attempts by paying $50', () => {
    let state = makeGame({ auctionUnbought: false });
    getPlayer(state, 'p1').inTimeout = true;
    getPlayer(state, 'p1').position = TIMEOUT_TILE_INDEX;

    // Doubles exit: moves 10 + 4 = 14 (Rio de Janeiro), no extra roll
    const doublesExit = reduce(
      state,
      { type: 'ROLL_DICE', playerId: 'p1' },
      { forcedDice: [2, 2] },
    );
    expect(doublesExit.state.players.p1?.inTimeout).toBe(false);
    expect(doublesExit.state.players.p1?.position).toBe(14);
    expect(doublesExit.state.canRollAgain).toBe(false);
    const afterDecline = reduce(doublesExit.state, { type: 'DECLINE_PROPERTY', playerId: 'p1' });
    expect(afterDecline.state.phase).toBe('AWAIT_END_TURN');

    // 3 failed non-doubles attempts
    state = makeGame({ auctionUnbought: false });
    getPlayer(state, 'p1').inTimeout = true;
    getPlayer(state, 'p1').position = TIMEOUT_TILE_INDEX;

    for (let attempt = 1; attempt <= 2; attempt++) {
      state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
      expect(state.players.p1?.inTimeout).toBe(true);
      expect(state.players.p1?.timeoutAttempts).toBe(attempt);
      state = reduce(state, { type: 'END_TURN', playerId: 'p1' }).state;
      state = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 2] }).state;
      state = reduce(state, { type: 'DECLINE_PROPERTY', playerId: 'p2' }).state;
      state = reduce(state, { type: 'END_TURN', playerId: 'p2' }).state;
    }

    const third = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [4, 6] });
    expect(third.state.players.p1?.inTimeout).toBe(false);
    expect(third.state.players.p1?.cash).toBe(1450);
    expect(third.state.players.p1?.position).toBe(20);
  });
});

describe('buying, rent, and taxes', () => {
  it('buys unowned property and charges doubled rent on full set', () => {
    let state = makeGame({ doubleRentOnFullSet: true });
    // p1 buys Kathmandu (1) and Pokhara (3) -> full Nepal set
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    getPlayer(state, 'p1').position = 0;

    // p1 rolls 1+2 = 3 (Pokhara) and buys it ($60)
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 2] }).state;
    expect(state.phase).toBe('AWAIT_BUY_DECISION');
    state = reduce(state, { type: 'BUY_PROPERTY', playerId: 'p1' }).state;
    expect(state.players.p1?.cash).toBe(1440);
    expect(state.ownership[3]?.ownerId).toBe('p1');
    state = reduce(state, { type: 'END_TURN', playerId: 'p1' }).state;

    // p2 lands on Kathmandu (1): base rent doubled
    getPlayer(state, 'p2').position = 39;
    const expectedBase = CORE_WORLD_TOUR_EDITION.tiles[1]?.rentTable?.[0] ?? 0;
    expect(expectedBase).toBeGreaterThan(0);
    const r = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 1] });
    expect(r.state.players.p2?.cash).toBe(1500 + 200 - expectedBase * 2);
    expect(r.state.players.p1?.cash).toBe(1440 + expectedBase * 2);
  });

  it('respects doubleRentOnFullSet: false and mortgaged full-set counting', () => {
    const state = makeGame({ doubleRentOnFullSet: false });
    state.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: true };
    state.turnIndex = 1; // p2's turn
    getPlayer(state, 'p2').position = 38;

    const base = CORE_WORLD_TOUR_EDITION.tiles[1]?.rentTable?.[0] ?? 0;
    const r = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 2] });
    expect(r.state.players.p2?.cash).toBe(1500 + 200 - base);

    // Landing on mortgaged tile 3 charges 0 rent
    const s2 = makeGame({ doubleRentOnFullSet: true });
    s2.ownership[1] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    s2.ownership[3] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: true };
    s2.turnIndex = 1;
    getPlayer(s2, 'p2').position = 0;
    const rMort = reduce(s2, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 2] });
    expect(rMort.state.players.p2?.cash).toBe(1500);
  });

  it('calculates airport and utility rent accurately', () => {
    // 3 airports owned (1 mortgaged) -> landing on unmortgaged airport charges $100
    let state = makeGame();
    state.ownership[5] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[15] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    state.ownership[25] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: true };
    state.turnIndex = 1;
    getPlayer(state, 'p2').position = 0;

    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [2, 3] }).state;
    expect(state.players.p2?.cash).toBe(1400);
    expect(state.players.p1?.cash).toBe(1600);

    // 1 utility -> 4x dice; 2 utilities -> 10x dice
    const u1 = makeGame();
    u1.ownership[12] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    u1.turnIndex = 1;
    getPlayer(u1, 'p2').position = 5;
    const resU1 = reduce(u1, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [3, 4] });
    expect(resU1.state.players.p2?.cash).toBe(1500 - 28);

    const u2 = makeGame();
    u2.ownership[12] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    u2.ownership[28] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    u2.turnIndex = 1;
    getPlayer(u2, 'p2').position = 5;
    const resU2 = reduce(u2, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [3, 4] });
    expect(resU2.state.players.p2?.cash).toBe(1500 - 70);
  });

  it('respects noRentInTimeout toggle', () => {
    const stateOn = makeGame({ noRentInTimeout: true });
    getPlayer(stateOn, 'p1').inTimeout = true;
    stateOn.ownership[5] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    stateOn.turnIndex = 1;
    const resOn = reduce(stateOn, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [2, 3] });
    expect(resOn.state.players.p2?.cash).toBe(1500);

    const stateOff = makeGame({ noRentInTimeout: false });
    getPlayer(stateOff, 'p1').inTimeout = true;
    stateOff.ownership[5] = { ownerId: 'p1', houses: 0, hasPalace: false, mortgaged: false };
    stateOff.turnIndex = 1;
    const resOff = reduce(stateOff, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [2, 3] });
    expect(resOff.state.players.p2?.cash).toBe(1475);
  });

  it('charges taxes and handles vacationCash Holiday pot', () => {
    let state = makeGame({ vacationCash: true, auctionUnbought: false });
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [1, 3] }).state; // tile 4 Income Tax $200
    expect(state.players.p1?.cash).toBe(1300);
    expect(state.bank.holidayPot).toBe(200);

    // Move p1 onto Holiday (20)
    getPlayer(state, 'p1').position = 15;
    state = reduce(state, { type: 'END_TURN', playerId: 'p1' }).state;
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 1] }).state; // Lucky Bag
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 2] }).state; // tile 5 Airport
    state = reduce(state, { type: 'DECLINE_PROPERTY', playerId: 'p2' }).state;
    state = reduce(state, { type: 'END_TURN', playerId: 'p2' }).state;

    const holidayRes = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [2, 3] });
    expect(holidayRes.state.players.p1?.position).toBe(20);
    expect(holidayRes.state.players.p1?.cash).toBe(1500);
    expect(holidayRes.state.bank.holidayPot).toBe(0);
  });

  it('determines highest net-worth winner when roundLimit is reached', () => {
    let state = makeGame({ roundLimit: 1 });
    // p1 buys tile 6 ($100) so cash 1400 + list price 100 = 1500
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p1' }, { forcedDice: [2, 4] }).state;
    state = reduce(state, { type: 'BUY_PROPERTY', playerId: 'p1' }).state;
    state = reduce(state, { type: 'END_TURN', playerId: 'p1' }).state;

    // p2 pays Income Tax $200 so net worth 1300
    state = reduce(state, { type: 'ROLL_DICE', playerId: 'p2' }, { forcedDice: [1, 3] }).state;
    const endRes = reduce(state, { type: 'END_TURN', playerId: 'p2' });
    expect(endRes.state.phase).toBe('GAME_OVER');
    expect(endRes.state.winnerId).toBe('p1');
    expect(endRes.state.winReason).toBe('ROUND_LIMIT');
  });
});
