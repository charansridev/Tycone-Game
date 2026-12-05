import {
  DEFAULT_HOMESTAY_SUPPLY,
  DEFAULT_PALACE_SUPPLY,
  PLAYER_COLORS,
  START_TILE_INDEX,
  TOKEN_AVATARS,
} from '../constants.js';
import { CORE_WORLD_TOUR_EDITION } from '../editions/coreBoard.js';
import { getEditionById } from '../editions/generated.js';
import { MIX_IT_UP_EDITION_ID, generateMixItUpEdition } from '../editions/mixItUp.js';
import { shuffleWithSeed } from '../rng.js';
import type { Edition } from '../schemas/edition.js';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '../schemas/settings.js';
import {
  EngineError,
  type BotDifficulty,
  type GameState,
  type PlayerState,
} from '../types/game.js';

export interface PlayerSeedInput {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  isBot?: boolean;
  botDifficulty?: BotDifficulty;
}

export interface CreateGameInput {
  gameId: string;
  seed: number;
  players: PlayerSeedInput[];
  settings?: Partial<RoomSettings>;
  edition?: Edition;
}

export function createInitialGameState(input: CreateGameInput): GameState {
  const settings: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...input.settings };
  const edition =
    input.edition ??
    (settings.editionId === MIX_IT_UP_EDITION_ID
      ? generateMixItUpEdition(input.seed)
      : (getEditionById(settings.editionId) ?? CORE_WORLD_TOUR_EDITION));

  if (input.players.length < 2 || input.players.length > settings.maxPlayers) {
    throw new EngineError(
      'INVALID_PLAYER_COUNT',
      `Game requires between 2 and ${settings.maxPlayers} players.`,
    );
  }

  let rngState = input.seed | 0 || 1;
  const rawIds = input.players.map((p) => p.id);
  let turnOrder = rawIds;
  if (settings.randomizePlayerOrder) {
    const shuffled = shuffleWithSeed(rawIds, rngState);
    turnOrder = shuffled.shuffled;
    rngState = shuffled.nextState;
  }

  const surpriseShuffle = shuffleWithSeed(
    edition.surpriseCards.map((c) => c.id),
    rngState,
  );
  rngState = surpriseShuffle.nextState;

  const luckyBagShuffle = shuffleWithSeed(
    edition.luckyBagCards.map((c) => c.id),
    rngState,
  );
  rngState = luckyBagShuffle.nextState;

  const players: Record<string, PlayerState> = {};
  input.players.forEach((p, idx) => {
    players[p.id] = {
      id: p.id,
      name: p.name,
      avatar: p.avatar ?? TOKEN_AVATARS[idx % TOKEN_AVATARS.length] ?? '🛺',
      color: p.color ?? PLAYER_COLORS[idx % PLAYER_COLORS.length] ?? '#ef4444',
      isBot: p.isBot ?? false,
      botDifficulty: p.botDifficulty,
      cash: settings.startingCash,
      position: START_TILE_INDEX,
      inTimeout: false,
      timeoutAttempts: 0,
      getOutCards: 0,
      bankrupt: false,
      disconnected: false,
      stats: {
        rentCollected: 0,
        rentPaid: 0,
        taxesPaid: 0,
        propertiesBought: 0,
        turnsTaken: 0,
        doublesRolled: 0,
        timeoutVisits: 0,
        netWorthHistory: [settings.startingCash],
      },
    };
  });

  return {
    gameId: input.gameId,
    seed: input.seed,
    rngState,
    settings,
    edition,
    players,
    turnOrder,
    turnIndex: 0,
    roundNumber: 1,
    turnCount: 0,
    phase: 'AWAIT_ROLL',
    lastDice: null,
    consecutiveDoubles: 0,
    canRollAgain: false,
    pendingBuyTileIndex: null,
    activeAuction: null,
    pendingDebt: null,
    pendingTrades: {},
    nextTradeSeq: 1,
    ownership: {},
    bank: {
      homestays: DEFAULT_HOMESTAY_SUPPLY,
      palaces: DEFAULT_PALACE_SUPPLY,
      holidayPot: 0,
    },
    decks: {
      surpriseOrder: surpriseShuffle.shuffled,
      surpriseCursor: 0,
      luckyBagOrder: luckyBagShuffle.shuffled,
      luckyBagCursor: 0,
    },
    tileLandCounts: {},
    winnerId: null,
    winReason: null,
  };
}
